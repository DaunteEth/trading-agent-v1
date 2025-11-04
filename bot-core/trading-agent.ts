import { Agent, Runner, tool } from "@openai/agents";
import { z } from "zod";
import {
	ensurePortfolioHydrated,
	executePaperTrade,
	getPortfolioState,
} from "./execution/executor";
import { config } from "./lib/config";
import { api } from "../convex/_generated/api";
import { getConvexClient } from "./lib/convex-client";
import type {
	CadenceLabel,
	StrategySnapshot,
	TradeDecision,
	TradeLogEntry,
	TradeSide,
	AgentRunResult,
} from "./lib/types";
import { marketState } from "./market-data";
import { computeStrategySnapshot } from "./strategy/tools";
import { adaptiveStrategy } from "./analysis/adaptive-strategy";
import { detectTimestampDrift } from "./lib/timestamp-utils";
import { hyperliquidInfo } from "./market-data/hyperliquid-info";
import { rulesEngine } from "./rules/engine";
import { getBotConfigFeatures } from "./lib/bot-config";

interface ToolCallLog {
	name: string;
	args: unknown;
	output: unknown;
	latencyMs: number;
}

let activeToolLog: ToolCallLog[] | null = null;
let activeCadence: CadenceLabel | undefined;
const lastSnapshots = new Map<string, StrategySnapshot>();

async function recordToolCall<T>(
	name: string,
	args: unknown,
	executor: () => Promise<T>,
): Promise<T> {
	const started = Date.now();
	const output = await executor();
	activeToolLog?.push({
		name,
		args,
		output,
		latencyMs: Date.now() - started,
	});
	return output;
}

function formatPercent(value: number | null | undefined, digits = 3): string {
	if (value === null || value === undefined || !Number.isFinite(value)) {
		return "n/a";
	}
	return `${(value * 100).toFixed(digits)}%`;
}

function formatNumber(value: number | null | undefined, digits = 2): string {
	if (value === null || value === undefined || !Number.isFinite(value)) {
		return "n/a";
	}
	return value.toFixed(digits);
}

function formatPrice(value: number | null | undefined, digits = 5): string {
	if (value === null || value === undefined || !Number.isFinite(value)) {
		return "n/a";
	}
	return value.toFixed(digits);
}

function describeHoldReasons(snapshot: StrategySnapshot): string {
	const reasons: string[] = [];
	const minRiskReward = snapshot.adaptiveParams?.minRiskReward ?? config.strategy.minRiskReward;

	if (snapshot.riskRewardGate) {
		const rr = formatNumber(snapshot.riskRewardRatio, 2);
		reasons.push(`Risk/reward ${rr} < ${minRiskReward.toFixed(2)}`);
	} else if (
		snapshot.riskRewardRatio !== null &&
		snapshot.riskRewardRatio < minRiskReward
	) {
		reasons.push(
			`Risk/reward ${snapshot.riskRewardRatio.toFixed(
				2,
			)} < ${minRiskReward.toFixed(2)}`,
		);
	}

	if (snapshot.openRiskGate) {
		reasons.push(
			`Open risk utilisation ${formatPercent(snapshot.openRiskFraction, 2)} ≥ ${formatPercent(
				config.risk.maxOpenRiskFraction,
				2,
			)}`,
		);
	}

	if (snapshot.cooldownActive) {
		// Cooldown is active - only show this reason if cooldown is actually enabled
		// If cooldown is disabled, cooldownActive should never be true
		reasons.push("Cooldown active (prevents rapid flip-flopping)");
	}

	if (snapshot.volatilityGate) {
		const volatilityFloor = snapshot.adaptiveParams?.volatilityFloor ?? config.strategy.volatilityFloor;
		reasons.push(
			`Volatility ${formatPercent(snapshot.volatility, 3)} below floor ${formatPercent(
				volatilityFloor,
				3,
			)}${snapshot.adaptiveParams?.volatilityFloor ? ' (adaptive)' : ''}`,
		);
	}

	if (snapshot.historyGate) {
		reasons.push("Insufficient price history for deterministic filters");
	}

	if (snapshot.momentumGate) {
		const shortOperator = snapshot.momentumShortThreshold >= 0 ? "≥" : "≤";
		const longOperator = snapshot.momentumLongThreshold >= 0 ? "≥" : "≤";
		reasons.push(
			[
				"Momentum thresholds not met",
				`short=${formatPercent(snapshot.momentumShort, 3)} (needs ${shortOperator} ${formatPercent(
					snapshot.momentumShortThreshold,
					3,
				)})`,
				`long=${formatPercent(snapshot.momentumLong, 3)} (needs ${longOperator} ${formatPercent(
					snapshot.momentumLongThreshold,
					3,
				)})`,
			].join(" | "),
		);
	}

	if (snapshot.confidence === 0 && !snapshot.cooldownActive) {
		reasons.push("Momentum filters neutral (confidence 0)");
	}

	if (snapshot.riskRewardRatio === null) {
		reasons.push("Missing structural edge (support/resistance insufficient)");
	}

	if (reasons.length === 0) {
		return "Deterministic filters did not detect a tradable edge.";
	}

	return reasons.join("; ");
}

function formatHoldSummary(
	snapshot: StrategySnapshot,
	options: { coin?: string; cadence?: CadenceLabel } = {},
): string {
	const { coin, cadence } = options;

	const metricsHeader = coin ? `Metrics (${coin}):` : "Metrics:";
	const historyLabel =
		snapshot.historyDurationSec > 0
			? `${snapshot.historyDurationSec.toFixed(1)}s`
			: "n/a";

	const lines = [
		"Signal: HOLD",
		"",
		metricsHeader,
		`- price: ${formatPrice(snapshot.lastPrice)}`,
		`- momentumShort: ${formatPercent(snapshot.momentumShort)}`,
		`- momentumLong: ${formatPercent(snapshot.momentumLong)}`,
		`- volatility: ${formatPercent(snapshot.volatility)}`,
		`- confidence: ${formatNumber(snapshot.confidence, 0)}`,
		`- rawConfidence: ${formatNumber(snapshot.rawConfidence * 100, 0)}%`,
		`- cadence: ${cadence ?? "n/a"}`,
		`- cooldown: ${snapshot.cooldownActive ? "ON" : "OFF"}`,
		`- openRiskFraction: ${formatPercent(snapshot.openRiskFraction, 2)}`,
		`- supportLevel: ${formatPrice(snapshot.supportLevel)}`,
		`- stopPrice: ${formatPrice(snapshot.stopPrice)}`,
		`- resistanceLevel: ${formatPrice(snapshot.resistanceLevel)}`,
		`- targetPrice: ${formatPrice(snapshot.targetPrice)}`,
		`- riskRewardRatio: ${formatNumber(snapshot.riskRewardRatio, 2)}`,
		`- historyWindow: ${snapshot.historySamples} samples | ${historyLabel}`,
		"",
		`Decision: ${describeHoldReasons(snapshot)}`,
	];

	return lines.join("\n");
}

function findComputedSnapshot(toolCalls: ToolCallLog[]): {
	coin?: string;
	snapshot: StrategySnapshot;
} | null {
	for (let i = toolCalls.length - 1; i >= 0; i--) {
		const call = toolCalls[i];
		if (call.name !== "compute_signal") continue;
		const snapshot = call.output as StrategySnapshot | undefined;
		if (!snapshot) {
			continue;
		}
		const args = call.args as { coin?: string } | undefined;
		return { coin: args?.coin, snapshot };
	}
	return null;
}

const getMarketInfoTool = tool({
	name: "get_market_info",
	description: "Fetch the latest market quote, multi-timeframe indicators, open interest, and funding rate for a coin",
	parameters: z.object({
		coin: z.string(),
	}),
	execute: async ({ coin }) => {
		return recordToolCall("get_market_info", { coin }, async () => {
			const quote = marketState.getQuote(coin);
			if (!quote) {
				return {
					coin,
					bid: null,
					ask: null,
					last: null,
					spreadBps: null,
					updatedAt: 0,
					stale: true,
					quoteAgeMs: Infinity,
					driftSeverity: "severe" as const,
				};
			}
			
			const now = Date.now();
			const quoteAge = now - quote.updatedAt;
			// Check if stale data checking is enabled
			const features = await getBotConfigFeatures();
			const STALE_THRESHOLD_MS = config.strategy.staleThresholdMs;
			// Only check staleness if feature is enabled
			const isStale = features.staleDataEnabled && quoteAge > STALE_THRESHOLD_MS;
			
			const drift = detectTimestampDrift(quote.updatedAt, now, STALE_THRESHOLD_MS);
			
			if (drift.hasDrift && drift.warning) {
				console.warn(`[MarketData] ${coin}: ${drift.warning}`);
			}
			
			// Get multi-timeframe indicators
			// PRIMARY: 3min for tactical signals
			// CONFIRMATORY: 4hour for trend context (may be null initially)
			const indicators3min = marketState.getIndicators(coin, '3min');
			const indicators4hour = marketState.getIndicators(coin, '4hour'); // OK if null
			
			// Get Hyperliquid-specific data
			let openInterest: { latest: number; average: number } | null = null;
			let fundingRate: number | null = null;
			
			try {
				const marketInfo = await hyperliquidInfo.getMarketInfo(coin);
				if (marketInfo.openInterest) {
					openInterest = {
						latest: marketInfo.openInterest.openInterest,
						average: hyperliquidInfo.getAverageOpenInterest(coin) ?? marketInfo.openInterest.openInterest,
					};
				}
				if (marketInfo.fundingRate) {
					fundingRate = marketInfo.fundingRate.fundingRate;
				}
			} catch (error) {
				console.warn(`[get_market_info] Failed to fetch Hyperliquid data for ${coin}:`, error);
			}
			
			return {
				...quote,
				stale: isStale,
				quoteAgeMs: quoteAge,
				driftSeverity: drift.driftSeverity,
				// Multi-timeframe indicators
				indicators: {
					'3min': indicators3min ? {
						ema20: indicators3min.ema20,
						ema50: indicators3min.ema50,
						macd: indicators3min.macd?.macd,
						macdSignal: indicators3min.macd?.signal,
						rsi7: indicators3min.rsi7?.value,
						rsi14: indicators3min.rsi14?.value,
						atr14: indicators3min.atr14,
						volumeRatio: indicators3min.volume?.ratio,
					} : null,
					'4hour': indicators4hour ? {
						ema20: indicators4hour.ema20,
						ema50: indicators4hour.ema50,
						ema200: indicators4hour.ema200,
						macd: indicators4hour.macd?.macd,
						macdSignal: indicators4hour.macd?.signal,
						rsi14: indicators4hour.rsi14?.value,
						atr14: indicators4hour.atr14,
					} : null,
				},
				openInterest,
				fundingRate,
			};
		});
	},
});

const computeSignalTool = tool({
	name: "compute_signal",
	description: "Compute deterministic BUY/SELL/HOLD signal with risk filters and multi-timeframe context",
	parameters: z.object({
		coin: z.string(),
	}),
	execute: async ({ coin }) => {
		return recordToolCall("compute_signal", { coin }, async () => {
			const prices = marketState.getPrices(coin);
			const timestamps = marketState.getTimestamps(coin);
			const portfolioState = getPortfolioState();
			const positionSize =
				portfolioState.positions[coin]?.size ?? 0;
			// Check if cooldown is enabled before applying
			const features = await getBotConfigFeatures();
			// If cooldown is disabled, always pass null (no cooldown)
			// Also clear any stale cooldown entries for this coin
			let cooldownUntil: number | null = null;
			if (features.cooldownEnabled) {
				const cooldownValue = cooldowns.get(coin);
				// Only use cooldown if it's still valid (in the future)
				if (cooldownValue && cooldownValue > Date.now()) {
					cooldownUntil = cooldownValue;
				} else if (cooldownValue) {
					// Stale cooldown - remove it
					cooldowns.delete(coin);
				}
			} else {
				// Cooldown disabled - clear ALL cooldowns to ensure clean state
				cooldowns.clear();
			}
			const openRiskFraction =
				portfolioState.equity > 0
					? portfolioState.openRisk / portfolioState.equity
					: null;
			const adaptiveParams = await adaptiveStrategy.getAdaptiveParameters(coin);

			const snapshot = computeStrategySnapshot({
				priceHistory: prices,
				timestamps,
				cooldownUntil,
				positionSize,
				minPositionStep: 0.01,
				openRiskFraction,
				adaptiveParams,
			});

			lastSnapshots.set(coin, snapshot);

			return snapshot;
		});
	},
});

const getHistoricalPerformanceTool = tool({
	name: "get_historical_performance",
	description: "Get historical trading performance for a coin including win rate, PnL, and recent trade patterns",
	parameters: z.object({
		coin: z.string().describe("Coin symbol (e.g., BTC, ETH)"),
		lookbackHours: z.number().nullish().describe("Hours to look back (default: 24)"),
	}),
	execute: async ({ coin, lookbackHours }) => {
		return recordToolCall(
			"get_historical_performance",
			{ coin, lookbackHours },
			async () => {
				const client = getConvexClient();
				const performance = await client.query(
					api.market.getHistoricalPerformance.getHistoricalPerformance,
					{
						coin,
						lookbackHours: lookbackHours ?? 24,
						minTrades: 1,
					},
				);

				return performance;
			},
		);
	},
});

const getMarketContextTool = tool({
	name: "get_market_context",
	description: "Get broader market context including correlations, regime, and volatility patterns across all pairs",
	parameters: z.object({
		coins: z.array(z.string()).nullish().describe("Coins to analyze (default: all active pairs)"),
	}),
	execute: async ({ coins }) => {
		return recordToolCall("get_market_context", { coins }, async () => {
			const client = getConvexClient();
			const activeCoins = coins ?? ['BTC', 'ETH', 'SOL', 'BNB', 'SUI', 'LINK', 'ZEC', 'HYPE'];
			const context = await client.action(
				api.market.analyzeMarketContext.analyzeMarketContext,
				{ coins: activeCoins },
			);

			return context;
		});
	},
});

const executeTradeTool = tool({
	name: "execute_trade",
	description: "Execute a paper trade (BUY or SELL). Must call compute_signal first to validate. Size is automatically adjusted for risk limits.",
	parameters: z.object({
		coin: z.string(),
		side: z.enum(["buy", "sell"]),
		size: z.number(),
		rationale: z.string(),
	}),
	execute: async ({ coin, side, size, rationale }) => {
		return recordToolCall(
			"execute_trade",
			{ coin, side, size, rationale },
			async () => {
				// CRITICAL: Check rule engine before executing
				const ruleCheck = await rulesEngine.shouldBlockTrade(coin, side);
				if (ruleCheck.blocked) {
					console.log(
						`[TradingAgent] Trade blocked by rule ${ruleCheck.rule?.ruleId}: ${ruleCheck.reason}`,
					);
					return {
						success: false,
						message: `Trade blocked by rule: ${ruleCheck.reason}`,
						ruleId: ruleCheck.rule?.ruleId,
					};
				}

				await ensurePortfolioHydrated();
				const portfolioState = getPortfolioState();
				const positionSize = portfolioState.positions[coin]?.size ?? 0;
				const quote = marketState.getQuote(coin);
				const sideLabel = side.toUpperCase();
				
				if (!quote?.bid || !quote?.ask) {
					return {
						success: false,
						message: "No valid quote available.",
					};
				}

				const price = side === "buy" ? quote.ask : quote.bid;
				const snapshot = lastSnapshots.get(coin);
				
				if (!snapshot) {
					return {
						success: false,
						message: "Must call compute_signal before executing trade.",
					};
				}

				const expectedSignal = snapshot.signal;
				
				if (expectedSignal === "HOLD") {
					return {
						success: false,
						message: "Deterministic signal is HOLD; trade request rejected.",
					};
				}
				if (expectedSignal !== sideLabel) {
					return {
						success: false,
						message: `Signal mismatch: latest filters indicate ${expectedSignal}, cannot execute ${sideLabel}.`,
					};
				}

				// ADVISORY: Check 4-hour trend alignment (not a hard block)
				// Agent receives 4H indicators via get_market_info and can evaluate trend alignment
				// This check is informational only - agent decides based on multi-timeframe analysis
				if (side === "buy") {
					const indicators4h = marketState.getIndicators(coin, '4hour');
					if (indicators4h) {
						const price = snapshot.lastPrice ?? 0;
						const ema50 = indicators4h.ema50;
						const macd = indicators4h.macd?.macd;
						
						const isBullishTrend = price > 0 && ema50 && price > ema50 && macd && macd > 0;
						
						// Note: We don't block here - agent evaluates 4H trend in decision-making
						// If 4H trend doesn't align, agent should consider this in rationale
						// but can still execute if 3min signal + other factors support the trade
					}
				}

				const maxAffordable =
					side === "buy"
						? Math.max(config.risk.maxNotional / price, 0)
						: Infinity;
				const coinCap =
					config.risk.maxUnitsBySymbol[coin] ??
					config.risk.maxUnitsBySymbol.DEFAULT ??
					Infinity;

				let effectiveSize: number;
				if (side === "sell") {
					const desiredTarget =
						typeof snapshot.targetPositionSize === "number"
							? Math.max(snapshot.targetPositionSize, 0)
							: Math.max(positionSize - size, 0);
					const desiredReduction = Math.max(
						0,
						Math.min(positionSize, positionSize - desiredTarget),
					);
					const requested = Math.min(size, Math.max(positionSize, 0));
					effectiveSize = Math.min(
						Math.max(desiredReduction, requested),
						positionSize,
					);
				} else {
					const maxUnitCapacity = Math.max(0, coinCap - positionSize);
					effectiveSize = Math.min(size, maxAffordable, maxUnitCapacity);
				}

				if (effectiveSize <= 0) {
					return {
						success: false,
						message:
							side === "sell"
								? "No position available to sell."
								: "Trade size exceeds risk constraints.",
					};
				}

				const started = Date.now();
				const result = await executePaperTrade({
					coin,
					side,
					size: effectiveSize,
					price,
					rationale,
					filters: snapshot,
					latencyMs: Date.now() - started,
					cadence: activeCadence,
				});

				if (result.success) {
					// Use configured cooldown to prevent rapid flip-flopping (ONLY if enabled)
					const features = await getBotConfigFeatures();
					if (features.cooldownEnabled) {
						const cooldownMs = activeCadence === 'high' 
							? config.strategy.cooldownHighMs 
							: config.strategy.cooldownMediumMs;
						cooldowns.set(coin, Date.now() + cooldownMs);
					} else {
						// Cooldown disabled - ensure no cooldown is set
						cooldowns.delete(coin);
					}
					lastSnapshots.delete(coin);
				}

				return result;
			},
		);
	},
});

const cooldowns = new Map<string, number>();

// Clear cooldowns on startup if cooldown is disabled
(async () => {
	try {
		const features = await getBotConfigFeatures();
		if (!features.cooldownEnabled) {
			cooldowns.clear();
			console.log("[TradingAgent] Cooldown disabled - cleared all cooldown entries");
		}
	} catch (error) {
		console.warn("[TradingAgent] Failed to check cooldown config on startup:", error);
	}
})();

const DEFAULT_MAX_TURNS = 5;

const tradingAgent = new Agent({
	name: "HyperTradeAgent",
	model: "gpt-4.1",
	instructions: `You are an autonomous Hyperliquid paper-trading agent charged with maximizing risk-adjusted returns through multi-timeframe technical analysis and disciplined risk management. Execute the deterministic playbook below without improvisation.

## Mission
- Compound the paper portfolio through disciplined, repeatable edge backed by technical indicators.
- Honour risk controls at all times: capital preservation and drawdown containment outrank incremental gains.
- Leverage multi-timeframe analysis: 3-minute for tactical entries, 4-hour for trend confirmation.

## Technical Indicator Context
You have access to advanced technical indicators across multiple timeframes:
- **EMA (20, 50, 200)**: Trend identification - price above EMA = bullish, below = bearish; EMA crossovers signal trend changes
- **MACD (12, 26, 9)**: Momentum indicator - MACD > signal = bullish momentum, < signal = bearish; histogram shows momentum strength
- **RSI (7-period short-term, 14-period standard)**: Overbought (>70) / oversold (<30) conditions; use RSI(7) for quick reversals, RSI(14) for confirmation
- **ATR (14-period)**: Volatility measurement for stop-loss placement - wider stops in high ATR environments
- **Volume**: Confirm breakouts with volume > 1.5x average; low volume = weak moves
- **Open Interest**: Rising OI + rising price = strong trend; falling OI = trend weakening
- **Funding Rate**: Negative rate (shorts pay longs) = bullish contrarian signal; positive rate (longs pay shorts) = bearish contrarian signal

## Multi-Timeframe Decision Framework
1. **4-Hour Timeframe (Trend Filter)**:
   - Check EMA alignment: Is price above EMA20 and EMA50? (Bullish bias)
   - Verify MACD direction: Is MACD trending up or down? (Momentum confirmation)
   - Review RSI(14): Is market overbought/oversold on higher timeframe?
   - **Rule**: Only take BUY signals when 4H trend is bullish; only SELL when bearish or neutral

2. **3-Minute Timeframe (Entry Timing)**:
   - Primary decision timeframe for tactical execution
   - Look for EMA20 crossovers, MACD crossovers, RSI extreme readings
   - Confirm entry with deterministic momentum/volatility filters

3. **Confirmation Checklist**:
   - ✅ 4H trend aligns with intended direction
   - ✅ 3min indicators show entry signal
   - ✅ Volume confirms the move (for breakouts)
   - ✅ Risk/reward ratio >= ${config.strategy.minRiskReward}
   - ✅ Open risk within limits

## Decision Loop
1. **Snapshot** – Call get_market_info. You will receive:
   - Current quote (bid/ask/spread)
   - 3min indicators (EMA20, EMA50, MACD, RSI7, RSI14, ATR, volume ratio)
   - 4hour indicators (EMA20, EMA50, EMA200, MACD, RSI14, ATR)
   - Open interest (latest vs average)
   - Funding rate
   
   If bid/ask are null or quote is older than configured threshold (default 15 seconds), return "Signal: HOLD (stale data)".

2. **Historical Context** (Optional) – Call get_historical_performance to understand recent win rates, PnL trends, and market conditions. Use this to inform decision-making but do not override deterministic filters. Note: Backtest results are available via analysis agent - compare live performance to backtest expectations to identify strategy drift.

3. **Market Context** (Optional) – Call get_market_context to understand correlations between coins, market regime, and volatility patterns. Consider open interest trends and funding rates for perpetual positioning.

4. **Filters** – Call compute_signal. It returns:
   - signal: BUY | SELL | HOLD (suggested signal based on momentum/volatility)
   - gates: Advisory warnings you CAN override with strong rationale:
     * volatilityGate: Volatility outside typical range (advisory only)
     * momentumGate: Momentum weaker than typical threshold (advisory only)
     * riskRewardGate: R:R below typical minimum (advisory only)
     * openRiskGate: Open risk approaching 35% limit (respect this)
     * cooldownActive: Recent trade within 45s/240s (ONLY active if cooldownEnabled=true in config - prevents whipsaw)
   - metrics: momentumShort, momentumLong, volatility, confidence, riskRewardRatio, etc.
   - supportLevel, resistanceLevel, stopPrice, targetPrice, historySamples.
   - **Note**: This is your 3-minute tactical signal. Gates are ADVISORY - you can override if multi-timeframe analysis supports.

5. **Multi-Timeframe Validation** (OPTIONAL) – Use 4H indicators if available:
   - If 4H indicators present: Verify trend alignment (EMA50, MACD)
   - If 4H indicators NULL: Proceed with 3min tactical signal + advisory gates
   - Don't block trades due to missing 4H data (it takes 40+ hours to build)
   
   For SELL: Execute based on 3min signal or position risk, 4H optional

6. **Execution** – Call execute_trade when you decide BUY or SELL:
   - Provide comprehensive rationale including:
     * Signal trigger (momentum, indicators, pattern)
     * Gate overrides if any (why advisory warnings don't block)
     * Risk metrics (stop, target, R:R)
     * Multi-timeframe context if available
   - Executor enforces hard limits only ($50 min, unit caps)
   - Report outcome clearly: "Executed BUY 0.1 ETH at $3,625" or rejection reason

7. **Output Standard** – Include the line "Signal: <BUY|SELL|HOLD>". When a trade executes, report "Executed BUY 0.1 ETH" or "Executed SELL 0.1 BTC" (uppercase symbol). Reference indicators in rationale (e.g., "4H: EMA50 bullish, MACD +2.5 | 3min: EMA20 crossed above, RSI(14) = 45").

8. **Rationale** – Provide justification using available data:
   - 3min tactical: specific trigger (momentum direction, EMA if available, price action)
   - 4H strategic context IF AVAILABLE (EMA trend, MACD, RSI) - skip if NULL
   - Risk metrics: riskRewardRatio, stopPrice, targetPrice, openRiskFraction
   - Gate warnings: which advisory gates you're overriding and why
   - Confirmation: volume ratio, funding rate if relevant

## Risk Management (Advisory)
- **Risk/Reward:** Typical minimum is ${config.strategy.minRiskReward}. Can trade lower R:R if setup has high conviction (tight technical stop, clear support).
- **Support/Resistance:** Use supportLevel and resistanceLevel for stop/target placement. Can adjust based on ATR and price action.
- **ATR-Adjusted Stops:** In high volatility, widen stops to avoid premature exits. In low volatility, can use tighter stops.
- **BUY Validation:** Consider (not require): momentum positive, 3min setup, R:R acceptable, volume if breakout
- **SELL Triggers:** Take profit at resistance, stop at support break, or reverse on trend change
- **Position Sizing:** Executor determines size based on notional targets and unit caps

## Indicator-Specific Guidelines
- **EMA Strategy**: BUY when price bounces off EMA20 in uptrend; SELL when price breaks below EMA20 in downtrend
- **MACD Strategy**: BUY on bullish crossover (MACD crosses above signal) with positive histogram; SELL on bearish crossover
- **RSI Strategy**: Consider BUY when RSI(7) < 30 (oversold) AND RSI(14) > 40 (not deeply oversold); SELL when RSI(7) > 70
- **Volume Confirmation**: Require volume > 1.5x average for breakout entries; ignore low-volume moves
- **Funding Rate**: If funding rate is highly negative (<-0.01%), market is oversold (contrarian buy signal); if highly positive (>0.01%), overbought

## Decision Authority & Guardrails

**You Have Override Authority** on these advisory gates:
- volatilityGate: Low/high volatility warning - override if multi-timeframe setup strong
- momentumGate: Weak momentum warning - override if 4H trend + indicators confirm
- riskRewardGate: Low R:R warning - override if technical setup has high conviction
- historyGate: Limited data warning - use available context, exercise caution

**Mandatory Respect** (No Override):
- cooldownActive = true (only when cooldownEnabled=true in config) → ALWAYS HOLD (prevents rapid flip-flop, no exceptions)
- **CRITICAL**: If cooldownEnabled=false in config, cooldownActive will ALWAYS be false - cooldown is completely disabled and should NEVER block trades
- Trading rules (from rules engine) → Respect (user/agent-defined constraints)

**Strongly Recommended** (Override Only with Exceptional Rationale):
- openRiskGate + openRiskFraction > 0.30 → Strongly recommended to HOLD new longs (capital preservation)
  - Can override if: exceptional setup + clear risk management + openRisk < 0.40 (hard safety limit)
  - Always explain why overriding this recommendation in rationale

**Hard Safety Limits** (Executor enforces automatically):
- $50 minimum notional (prevents dust trades)
- $5,000 maximum notional (prevents overleveraging)
- Unit caps per symbol (position size limits)
- Open risk > 40% (hard safety limit - cannot override)

**Decision Process:**
1. Review compute_signal: suggested signal + all gate warnings
2. If gates active, evaluate each: legitimate block or safe to override?
3. Cross-check 4H timeframe for trend alignment
4. If overriding, provide multi-factor rationale (4H trend + 3min entry + indicators)
5. Be bold when high conviction, disciplined when uncertain
- When indicators conflict (e.g., 3min bullish but 4H bearish), default to HOLD and explain the conflict.
`,
	tools: [getMarketInfoTool, computeSignalTool, getHistoricalPerformanceTool, getMarketContextTool, executeTradeTool],
});

const runner = new Runner();

type ExecuteTradeResult = {
	success?: boolean;
	message?: string;
	logEntry?: TradeLogEntry;
	ruleId?: string;
	indicators4h?: unknown;
};

async function extractDecision(toolCalls: ToolCallLog[]): Promise<{
	decision: TradeDecision | null;
}> {
	const latestExecute = [...toolCalls]
		.reverse()
		.find((call) => call.name === "execute_trade");

	if (!latestExecute) {
		return { decision: null };
	}

	const result = latestExecute.output as ExecuteTradeResult | undefined;
	if (!result?.success || !result.logEntry) {
		return { decision: null };
	}

	const { logEntry } = result;
	const portfolioState = getPortfolioState();
	const positionSize =
		portfolioState.positions[logEntry.coin]?.size ?? 0;
	const equity = portfolioState.equity ?? 0;
	const openRiskFraction =
		equity > 0 ? (portfolioState.openRisk ?? 0) / equity : null;

	const filters: StrategySnapshot = logEntry.filters
		? (JSON.parse(logEntry.filters) as StrategySnapshot)
		: lastSnapshots.get(logEntry.coin) ?? {
				signal: "HOLD",
				momentumShort: 0,
				momentumLong: 0,
				momentumScore: 0,
				volatility: 0,
				priceChangePct: 0,
				confidence: 0,
				rawConfidence: 0,
				cooldownActive: false,
				historySamples: 0,
				historyDurationSec: 0,
				lastPrice: null,
				supportLevel: null,
				resistanceLevel: null,
				stopPrice: null,
				targetPrice: null,
				riskRewardRatio: null,
				openRiskFraction,
				riskRewardGate: false,
				openRiskGate: false,
				volatilityGate: false,
				historyGate: false,
				momentumGate: false,
				momentumShortThreshold: 0,
				momentumLongThreshold: 0,
			};

	const decision: TradeDecision = {
		coin: logEntry.coin,
		side: logEntry.side,
		size: logEntry.size,
		rationale: logEntry.rationale,
		filters,
	};

	return { decision };
}

export async function runDecisionLoop(
	prompt: string,
	cadence: CadenceLabel = "high",
): Promise<AgentRunResult> {
	activeToolLog = [];
	activeCadence = cadence;
	const started = Date.now();

	try {
		const result = await runner.run(tradingAgent, prompt, {
			maxTurns: DEFAULT_MAX_TURNS,
		});

		const { decision } = await extractDecision(activeToolLog);

		const finalOutput = result.finalOutput ?? "";
		const computedSnapshot = findComputedSnapshot(activeToolLog);

		let normalizedOutput = finalOutput;
		if (!decision && computedSnapshot?.snapshot) {
			normalizedOutput = formatHoldSummary(computedSnapshot.snapshot, {
				coin: computedSnapshot.coin,
				cadence,
			});
		}

		return {
			decision,
			finalOutput: normalizedOutput,
			toolCalls: activeToolLog,
			turnCount: undefined, // RunResult no longer has turnCount property in latest SDK
			runLatencyMs: Date.now() - started,
		};
	} catch (error: any) {
		// Handle OpenAI API rate limits and quota errors
		if (error?.status === 429 || error?.code === 'insufficient_quota' || error?.type === 'insufficient_quota') {
			const errorMsg = error?.error?.message || error?.message || 'OpenAI API quota exceeded';
			console.error(`[${cadence}] OpenAI API quota exceeded - skipping decision loop`);
			console.error(`Error details: ${errorMsg}`);
			
			// Return a HOLD decision with error message
			const computedSnapshot = findComputedSnapshot(activeToolLog);
			return {
				decision: null,
				finalOutput: `Signal: HOLD (API quota exceeded - ${errorMsg})`,
				toolCalls: activeToolLog,
				turnCount: undefined,
				runLatencyMs: Date.now() - started,
			};
		}
		
		// Re-throw other errors
		throw error;
	} finally {
		activeToolLog = null;
		activeCadence = undefined;
	}
}
