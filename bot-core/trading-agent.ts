import { Agent, Runner, tool } from "@openai/agents";
import { z } from "zod";
import { executePaperTrade, getPortfolioState } from "./execution/executor";
import { config } from "./lib/config";
import type {
	CadenceLabel,
	StrategySnapshot,
	TradeDecision,
	TradeLogEntry,
	TradeSide,
} from "./lib/types";
import { marketState } from "./market-data";
import { computeStrategySnapshot } from "./strategy/tools";

interface ToolCallLog {
	name: string;
	args: unknown;
	output: unknown;
	latencyMs: number;
}

export interface AgentRunResult {
	decision: TradeDecision | null;
	finalOutput: string;
	toolCalls: ToolCallLog[];
	runLatencyMs: number;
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
	const minRiskReward = config.strategy.minRiskReward ?? 3;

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
		reasons.push("Cooldown active");
	}

	if (snapshot.volatilityGate) {
		const volatilityFloor = config.strategy.volatilityFloor;
		reasons.push(
			`Volatility ${formatPercent(snapshot.volatility, 3)} below floor ${formatPercent(
				volatilityFloor,
				3,
			)}`,
		);
	}

	if (snapshot.historyGate) {
		reasons.push("Insufficient price history for deterministic filters");
	}

	if (snapshot.momentumGate) {
		reasons.push(
			[
				"Momentum thresholds not met",
				`short=${formatPercent(snapshot.momentumShort, 3)} (needs ≥ ${formatPercent(
					snapshot.momentumShortThreshold,
					3,
				)})`,
				`long=${formatPercent(snapshot.momentumLong, 3)} (needs ≥ ${formatPercent(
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
	description: "Fetch the latest market quote for a coin",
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
				};
			}
			return quote;
		});
	},
});

const computeSignalTool = tool({
	name: "compute_signal",
	description: "Calculate deterministic strategy filters for a coin",
	parameters: z.object({
		coin: z.string(),
	}),
	execute: async ({ coin }) => {
		return recordToolCall("compute_signal", { coin }, async () => {
			const prices = marketState.getPrices(coin);
			const timestamps = marketState.getTimestamps(coin);
			const cooldownUntil = cooldowns.get(coin) ?? null;
			const portfolio = getPortfolioState();
			const positionSize = portfolio.positions[coin]?.size ?? 0;
			const equity = portfolio.equity ?? 0;
			const openRiskFraction =
				equity > 0 ? (portfolio.openRisk ?? 0) / equity : null;
			const snapshot = computeStrategySnapshot({
				priceHistory: prices,
				timestamps,
				cooldownUntil,
				positionSize,
				minPositionStep: 0.01,
				openRiskFraction,
			});
			lastSnapshots.set(coin, snapshot);
			return snapshot;
		});
	},
});

const executeTradeTool = tool({
	name: "execute_trade",
	description: "Submit a paper trade with risk checks",
	parameters: z.object({
		coin: z.string(),
		side: z.enum(["buy", "sell"]),
		size: z.number(),
		rationale: z.string().min(1),
	}),
	execute: async ({ coin, side, size, rationale }) => {
		return recordToolCall(
			"execute_trade",
			{ coin, side, size, rationale },
			async () => {
				const portfolio = getPortfolioState();
				const positionSize = portfolio.positions[coin]?.size ?? 0;
				const equity = portfolio.equity ?? 0;
				const openRiskFraction =
					equity > 0 ? (portfolio.openRisk ?? 0) / equity : 1;
				if (
					side === "buy" &&
					openRiskFraction >= config.risk.maxOpenRiskFraction - 1e-4
				) {
					return {
						success: false,
						message: "Open risk limit reached; skipping additional buys.",
					};
				}
				const quote = marketState.getQuote(coin);
				const price = side === "buy" ? quote?.ask : quote?.bid;
				if (!price) {
					return { success: false, message: "No market price available." };
				}

				const cachedSnapshot = lastSnapshots.get(coin);
				const snapshot =
					cachedSnapshot ??
					computeStrategySnapshot({
						priceHistory: marketState.getPrices(coin),
						timestamps: marketState.getTimestamps(coin),
						cooldownUntil: cooldowns.get(coin) ?? null,
						positionSize,
						minPositionStep: 0.01,
						openRiskFraction,
					});
				const expectedSignal = snapshot.signal;
				const sideLabel = side === "buy" ? "BUY" : "SELL";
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
				if (
					side === "buy" &&
					(snapshot.riskRewardRatio ?? 0) < config.strategy.minRiskReward
				) {
					return {
						success: false,
						message: `Risk/reward below threshold (${snapshot.riskRewardRatio?.toFixed(
							2,
						) ?? "n/a"} < ${config.strategy.minRiskReward}); skipping BUY.`,
					};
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
					const result = executePaperTrade({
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
			cooldowns.set(coin, Date.now() + 2_000);
			lastSnapshots.delete(coin);
		}

				return result;
			},
		);
	},
});

const cooldowns = new Map<string, number>();

const DEFAULT_MAX_TURNS = 5;

const tradingAgent = new Agent({
	name: "HyperTradeAgent",
	model: "gpt-4.1",
	instructions: `You are an autonomous Hyperliquid paper-trading agent charged with maximizing risk-adjusted returns while protecting capital. Execute the deterministic playbook below without improvisation.

## Mission
- Compound the paper portfolio through disciplined, repeatable edge.
- Honour risk controls at all times: capital preservation and drawdown containment outrank incremental gains.

## Decision Loop
1. **Snapshot** – Call get_market_info. If bid/ask are null or the quote timestamp is older than 5 seconds, return "Signal: HOLD (stale data)" and take no trade.
2. **Filters** – Call compute_signal. It returns:
   - signal: BUY | SELL | HOLD (already factors in cooldowns, volatility floor, position size, and open-risk caps).
   - momentumShort / momentumLong, volatility, confidence, notes, targetPositionSize.
   - supportLevel, resistanceLevel, stopPrice, targetPrice, historySamples, historyDurationSec, riskRewardRatio, openRiskFraction.
3. **Execution** – Follow the deterministic signal exactly:
   - BUY  → call execute_trade with side=buy, size=0.1. The tool automatically clamps for per-symbol unit caps and open-risk guardrails.
   - SELL → call execute_trade with side=sell, size=0.1. The tool may scale size to reach the recommended target exposure.
   - HOLD → do not trade; respond with the filter metrics.
4. **Output Standard** – Include the line "Signal: <BUY|SELL|HOLD>". When a trade executes, report "Executed BUY 0.1 ETH" or "Executed SELL 0.1 BTC" (uppercase symbol).
5. **Rationale** – Summarize momentumShort, momentumLong, volatility, confidence, cooldown state, openRiskFraction, supportLevel/stopPrice, resistanceLevel/targetPrice, and the computed riskRewardRatio so downstream systems can audit the decision.

## Risk & Edge Requirements
- Respect \`riskRewardRatio >= 3\`. If the ratio is missing, below threshold, or derived stop/target values look invalid (stop not below price for BUY, target not above price), respond with HOLD and describe the issue.
- Use \`supportLevel\` and \`resistanceLevel\` to ground entries at local structure. Reference the active price window via \`historyDurationSec\` to show the timeframe you are acting on.
- A BUY is only valid when risk guardrails pass, volatility is within range, and open risk (\`openRiskFraction\`) leaves headroom. Do not request execution if any guardrail fails; instead, log HOLD with the failing constraint.
- When SELLing, explain whether you are trimming toward \`targetPositionSize\` or fully flattening because long momentum deteriorated.

## Guardrails
- Do not invent or override rules; the compute_signal output is the single source of truth.
- Do not pursue impulsive trades; focus on precision entries that align with the deterministic filters.
`,
	tools: [getMarketInfoTool, computeSignalTool, executeTradeTool],
});

const runner = new Runner();

type ExecuteTradeResult = {
	success?: boolean;
	message?: string;
	logEntry?: TradeLogEntry;
};

function extractDecision(toolCalls: ToolCallLog[]): {
	decision: TradeDecision | null;
} {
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
		? (() => {
				try {
					return JSON.parse(logEntry.filters ?? "{}") as StrategySnapshot;
				} catch {
					return computeStrategySnapshot({
						priceHistory: marketState.getPrices(logEntry.coin),
						timestamps: marketState.getTimestamps(logEntry.coin),
						cooldownUntil: cooldowns.get(logEntry.coin) ?? null,
						positionSize,
						minPositionStep: 0.01,
						openRiskFraction,
					});
				}
		  })()
		: computeStrategySnapshot({
				priceHistory: marketState.getPrices(logEntry.coin),
				timestamps: marketState.getTimestamps(logEntry.coin),
				cooldownUntil: cooldowns.get(logEntry.coin) ?? null,
				positionSize,
				minPositionStep: 0.01,
				openRiskFraction,
		  });

	return {
		decision: {
			coin: logEntry.coin,
			side: logEntry.side,
			size: logEntry.size,
			rationale: logEntry.rationale,
			filters,
		},
	};
}

export async function runDecisionLoop(
	prompt: string,
	cadence?: CadenceLabel,
): Promise<AgentRunResult> {
	activeToolLog = [];
	activeCadence = cadence;
	const startedAt = Date.now();
	try {
	const result = await runner.run(
		tradingAgent,
		[{ role: "user", content: prompt }],
			{ maxTurns: DEFAULT_MAX_TURNS },
	);
		const runLatencyMs = Date.now() - startedAt;

		const finalOutput =
			typeof result.finalOutput === "string"
				? result.finalOutput
				: JSON.stringify(result.finalOutput);

		const toolCalls = activeToolLog ?? [];
		activeToolLog = null;

		const { decision } = extractDecision(toolCalls);
		let resolvedOutput = finalOutput;
		if (!decision) {
			const snapshotResult = findComputedSnapshot(toolCalls);
			if (snapshotResult) {
				resolvedOutput = formatHoldSummary(snapshotResult.snapshot, {
					coin: snapshotResult.coin,
					cadence,
				});
			}
		}

		return {
			decision,
			finalOutput: resolvedOutput,
			toolCalls,
			runLatencyMs,
		};
	} finally {
		activeCadence = undefined;
	}
}
export function getLatestSnapshot(coin: string): StrategySnapshot | undefined {
	return lastSnapshots.get(coin);
}
