import { config, RISK_LIMITS } from "../lib/config";
import type { StrategySnapshot } from "../lib/types";
import { validateTimestampOrder } from "../lib/timestamp-utils";
import type { AdaptiveParameters } from "../analysis/adaptive-strategy";

export interface SignalInput {
	priceHistory: number[];
	timestamps: number[];
	cooldownUntil: number | null;
	positionSize?: number;
	minPositionStep?: number;
	openRiskFraction?: number | null;
	adaptiveParams?: AdaptiveParameters;
}

const SHORT_WINDOW_MS = 20_000; // 20 seconds
const LONG_WINDOW_MS = 90_000; // 90 seconds
const MIN_HISTORY = config.strategy.minSamples ?? 120;
const VOLATILITY_MAX = 0.001; // 0.10 %
const VOLATILITY_MIN = config.strategy.volatilityFloor; // e.g. 0.03 %
const MOMENTUM_BUY_THRESHOLD_BASE = 0.00018; // 0.018 %
const MOMENTUM_SELL_THRESHOLD_BASE = -MOMENTUM_BUY_THRESHOLD_BASE;
const MOMENTUM_LONG_CONFIRMATION_BASE = MOMENTUM_BUY_THRESHOLD_BASE / 2;
const EPSILON = 1e-8;
const SUPPORT_RESISTANCE_LOOKBACK =
	Math.max(config.strategy.supportResistanceLookbackSamples ?? 240, MIN_HISTORY);
const SUPPORT_PERCENTILE_BASE = config.strategy.supportPercentile ?? 0.20;
const RESISTANCE_PERCENTILE_BASE = config.strategy.resistancePercentile ?? 0.80;
const MIN_RISK_REWARD_BASE = config.strategy.minRiskReward;
const MIN_RISK_DISTANCE_PCT = Math.max(
	config.strategy.minRiskDistancePct ?? 0.0015,
	0.0001,
);

export function computeStrategySnapshot(input: SignalInput): StrategySnapshot {
	const {
		priceHistory,
		timestamps,
		cooldownUntil,
		positionSize = 0,
		minPositionStep = 0.05,
		adaptiveParams,
	} = input;

	// Use adaptive parameters if provided, otherwise use config defaults
	const VOLATILITY_MIN_ADAPTIVE = adaptiveParams?.volatilityFloor ?? config.strategy.volatilityFloor;
	const MOMENTUM_BUY_THRESHOLD = adaptiveParams?.momentumBuyThreshold ?? MOMENTUM_BUY_THRESHOLD_BASE;
	const MOMENTUM_SELL_THRESHOLD = adaptiveParams?.momentumSellThreshold ?? MOMENTUM_SELL_THRESHOLD_BASE;
	const MOMENTUM_LONG_CONFIRMATION = adaptiveParams?.momentumBuyThreshold 
		? adaptiveParams.momentumBuyThreshold / 2 
		: MOMENTUM_LONG_CONFIRMATION_BASE;
	const SUPPORT_PERCENTILE = adaptiveParams?.supportPercentile ?? SUPPORT_PERCENTILE_BASE;
	const RESISTANCE_PERCENTILE = adaptiveParams?.resistancePercentile ?? RESISTANCE_PERCENTILE_BASE;
	const MIN_RISK_REWARD = adaptiveParams?.minRiskReward ?? MIN_RISK_REWARD_BASE;

	const latestIdx = priceHistory.length - 1;
	const latestPrice = priceHistory.at(-1) ?? 0;
	const latestTs = timestamps.at(-1) ?? 0;

	// Validate timestamp ordering
	if (timestamps.length > 1) {
		const orderCheck = validateTimestampOrder(timestamps);
		if (!orderCheck.isValid) {
			console.warn(
				`Timestamp ordering issue detected for coin (index ${orderCheck.firstOutOfOrderIndex}). ` +
					`Timestamps may be out of order due to async queue processing.`,
			);
		}
	}

	const findIndexForWindow = (windowMs: number) => {
		const target = latestTs - windowMs;
		for (let i = timestamps.length - 1; i >= 0; i--) {
			if (timestamps[i] <= target) {
				return i;
			}
		}
		return 0;
	};

	const shortIdx = findIndexForWindow(SHORT_WINDOW_MS);
	const longIdx = findIndexForWindow(LONG_WINDOW_MS);

	const shortBase = priceHistory[shortIdx] ?? latestPrice;
	const longBase = priceHistory[longIdx] ?? latestPrice;
	const startPrice = priceHistory[0] ?? latestPrice;

	const momentumShort = shortBase ? (latestPrice - shortBase) / shortBase : 0;
	const momentumLong = longBase ? (latestPrice - longBase) / longBase : 0;
	const priceChangePct = startPrice ? (latestPrice - startPrice) / startPrice : 0;

	const volatility = calculateVolatility(priceHistory.slice(-60));
	const cooldownActive = Boolean(cooldownUntil && cooldownUntil > Date.now());
	const hasPosition = positionSize > minPositionStep / 2;
	const openRiskFraction =
		typeof input.openRiskFraction === "number"
			? Math.max(0, input.openRiskFraction)
			: null;

	let signal: StrategySnapshot["signal"] = "HOLD";
	let confidence = 0;
	let rawConfidence = 0;

	const momentumScore = momentumShort;
	const withinVolatilityRange =
		volatility <= VOLATILITY_MAX && volatility >= VOLATILITY_MIN_ADAPTIVE;
	const sufficientHistory = priceHistory.length >= MIN_HISTORY;
	
	// Dynamic lot sizing based on USD notional value
	const MIN_TRADE_NOTIONAL = config.strategy.minTradeNotional;
	const TARGET_TRADE_NOTIONAL = config.strategy.targetTradeNotional;
	const lastPrice = latestPrice ?? priceHistory.at(-1) ?? 0;
	
	const dynamicLotSize = lastPrice > 0 
		? Math.max(MIN_TRADE_NOTIONAL / lastPrice, config.strategy.minLotSize)
		: config.strategy.minLotSize;
	
	const lotUnit = Math.max(dynamicLotSize, minPositionStep);
	const positionWeight = Math.min(1, positionSize / Math.max(lotUnit, EPSILON));
	const sampleRatio = Math.min(
		1,
		priceHistory.length / Math.max(MIN_HISTORY, 1),
	);
	const volatilityRange = Math.max(VOLATILITY_MAX - VOLATILITY_MIN_ADAPTIVE, EPSILON);
	const rawVolatilityStrength =
		(volatility - VOLATILITY_MIN_ADAPTIVE) / volatilityRange;
	const volatilityStrength = Math.min(
		1,
		Math.max(rawVolatilityStrength, 0),
	);
	const lookbackSamples = Math.min(
		priceHistory.length,
		Math.max(SUPPORT_RESISTANCE_LOOKBACK, 1),
	);
	const recentPrices =
		lookbackSamples > 0
			? priceHistory.slice(-lookbackSamples).filter(Number.isFinite)
			: [];
	const supportLevel =
		recentPrices.length > 0
			? quantile(recentPrices, Math.max(SUPPORT_PERCENTILE, 0.20))
			: null;
	const resistanceLevel =
		recentPrices.length > 0
			? quantile(recentPrices, Math.min(RESISTANCE_PERCENTILE, 0.80))
			: null;
	const minRiskDistance = latestPrice * Math.max(MIN_RISK_DISTANCE_PCT, 0.0015);
	const stopPrice = deriveStopPrice(
		latestPrice,
		supportLevel,
		minRiskDistance,
	);
	const targetPrice = deriveTargetPrice(
		latestPrice,
		resistanceLevel,
		minRiskDistance,
	);
	let riskRewardRatio: number | null = null;
	if (
		stopPrice !== null &&
		targetPrice !== null &&
		targetPrice > latestPrice &&
		stopPrice < latestPrice
	) {
		const risk = latestPrice - stopPrice;
		const reward = targetPrice - latestPrice;
		if (risk > EPSILON && reward > EPSILON) {
			riskRewardRatio = reward / risk;
		}
	}
	const riskRewardSatisfied =
		riskRewardRatio !== null && riskRewardRatio >= MIN_RISK_REWARD;
	const riskLimitReached =
		openRiskFraction !== null &&
		openRiskFraction >= RISK_LIMITS.ADVISORY_THRESHOLD - 1e-4;
	let riskRewardGate = false;
	let openRiskGate = false;
	const buyMomentumSatisfied =
		!hasPosition &&
		momentumShort >= MOMENTUM_BUY_THRESHOLD &&
		momentumLong >= MOMENTUM_LONG_CONFIRMATION;
	const sellMomentumSatisfied =
		hasPosition &&
		momentumShort <= MOMENTUM_SELL_THRESHOLD &&
		momentumLong <= -MOMENTUM_LONG_CONFIRMATION;
	let momentumGate = false;

	// ADVISORY MODE: Suggest signal based on momentum DIRECTION (not thresholds)
	// AI receives suggestion + full context and makes final decision
	// CRITICAL: Only block signal generation if cooldown is ACTUALLY active
	// If cooldown is disabled, cooldownActive will be false, so signals can generate
	if (!cooldownActive) {
		if (!hasPosition && momentumShort > 0 && momentumLong > 0) {
			// Positive momentum (even if weak) → suggest BUY
			signal = "BUY";
			// Confidence based on momentum strength
			const momentumStrength = Math.min(1, Math.abs(momentumShort) / 0.001); // Scale to 0.1%
			const blended =
				momentumStrength *
				Math.max(volatilityStrength, 0.05) *
				Math.max(sampleRatio, 0.1);
			rawConfidence = Math.min(1, Math.sqrt(blended));
			confidence = Math.round(100 * rawConfidence);
		} else if (
			hasPosition &&
			momentumShort < 0 &&
			momentumLong < 0
		) {
			// Negative momentum → suggest SELL
			signal = "SELL";
			const absShort = Math.abs(momentumShort);
			const momentumStrength = Math.min(1, absShort / 0.001); // Scale to 0.1%
			const inventoryStrength = Math.min(1, Math.max(positionWeight, 0.1));
			const blended =
				momentumStrength *
				Math.max(volatilityStrength, 0.05) *
				Math.max(sampleRatio, 0.1) *
				inventoryStrength;
			rawConfidence = Math.min(1, Math.sqrt(blended));
			confidence = Math.round(100 * rawConfidence);
		}
	} else {
		// Cooldown is active - force HOLD signal
		// This only happens when cooldownEnabled=true AND recent trade occurred
		signal = "HOLD";
		confidence = 0;
		rawConfidence = 0;
	}
	// ADVISORY: Set gate flags but don't override signal
	// AI will see these warnings and make informed decision
	if (!riskRewardSatisfied) {
		riskRewardGate = true;
	}
	if (riskLimitReached) {
		openRiskGate = true;
	}
	if (signal === "HOLD" && !cooldownActive) {
		if (!hasPosition && !buyMomentumSatisfied) {
			momentumGate = true;
		} else if (hasPosition && !sellMomentumSatisfied) {
			momentumGate = true;
		}
	}
	confidence = Math.max(0, Math.min(confidence, 100));

	const notes = [
		`short=${(momentumShort * 100).toFixed(3)}%`,
		`long=${(momentumLong * 100).toFixed(3)}%`,
		`vol=${(volatility * 100).toFixed(3)}%`,
		`samples=${priceHistory.length}`,
		cooldownActive ? "cooldown=ON" : "cooldown=OFF",
		`position=${positionSize.toFixed(4)}`,
		riskRewardRatio !== null
			? `rr=${riskRewardRatio.toFixed(2)}`
			: "rr=n/a",
		`tf=${historyDurationSec(timestamps, lookbackSamples).toFixed(1)}s`,
		supportLevel !== null ? `support=${supportLevel.toFixed(2)}` : null,
		resistanceLevel !== null ? `resist=${resistanceLevel.toFixed(2)}` : null,
		riskRewardGate ? "rrGate=ON" : null,
		openRiskGate ? "riskLimit=ON" : null,
	]
		.filter(Boolean)
		.join(" ");

	let targetPositionSize = positionSize;
	if (signal === "SELL" && hasPosition) {
		const flattenFraction = config.risk.sellFlattenFraction;
		const flattened = Math.max(0, positionSize * (1 - flattenFraction));
		targetPositionSize =
			Math.abs(momentumLong) >= config.strategy.sellFullExitMomentumLong
				? 0
				: flattened;
	}

	const momentumShortThreshold = hasPosition
		? MOMENTUM_SELL_THRESHOLD
		: MOMENTUM_BUY_THRESHOLD;
	const momentumLongThreshold = hasPosition
		? -MOMENTUM_LONG_CONFIRMATION
		: MOMENTUM_LONG_CONFIRMATION;

	return {
		signal,
		momentumShort,
		momentumLong,
		momentumScore,
		volatility,
		priceChangePct,
		confidence,
		rawConfidence,
		cooldownActive,
		notes,
		targetPositionSize,
		historySamples: priceHistory.length,
		historyDurationSec: historyDurationSec(timestamps, priceHistory.length),
		lastPrice: Number.isFinite(latestPrice) && latestPrice > 0 ? latestPrice : null,
		supportLevel,
		resistanceLevel,
		stopPrice,
		targetPrice,
		riskRewardRatio,
		openRiskFraction,
		riskRewardGate,
		openRiskGate,
		volatilityGate: !withinVolatilityRange,
		historyGate: !sufficientHistory,
		momentumGate,
		momentumShortThreshold,
		momentumLongThreshold,
		adaptiveParams,
	};
}

function calculateVolatility(prices: number[]): number {
	if (prices.length < 2) return 0;
	const returns: number[] = [];
	for (let i = 1; i < prices.length; i++) {
		const prev = prices[i - 1];
		const current = prices[i];
		if (prev > 0) {
			returns.push(Math.log(current / prev));
		}
	}
	if (!returns.length) return 0;
	const mean =
		returns.reduce((acc, value) => acc + value, 0) / returns.length;
	const variance =
		returns.reduce((acc, value) => acc + (value - mean) ** 2, 0) /
		Math.max(returns.length - 1, 1);
	return Math.sqrt(variance);
}

function quantile(values: number[], percentile: number): number | null {
	if (!values.length) return null;
	const sorted = [...values].sort((a, b) => a - b);
	const clamped = Math.min(Math.max(percentile, 0), 1);
	const index = (sorted.length - 1) * clamped;
	const lower = Math.floor(index);
	const upper = Math.ceil(index);
	if (lower === upper) {
		return sorted[lower];
	}
	const fraction = index - lower;
	return sorted[lower] + (sorted[upper] - sorted[lower]) * fraction;
}

function deriveStopPrice(
	latestPrice: number,
	supportLevel: number | null,
	minDistance: number,
): number | null {
	if (!(latestPrice > 0)) return null;
	// Baseline: 1.5% below entry (was 2%)
	const baseline = latestPrice * 0.985;
	if (baseline <= 0) {
		return Math.max(latestPrice * 0.5, EPSILON);
	}
	if (supportLevel === null) {
		return baseline;
	}
	// Use support but ensure it's not too tight
	const candidate = Math.min(supportLevel, baseline);
	const distance = latestPrice - candidate;
	
	// Ensure minimum 0.75% distance (half of baseline)
	if (distance < latestPrice * 0.0075) {
		return latestPrice * 0.9925; // 0.75% below entry
	}
	
	return candidate > 0 ? candidate : baseline;
}

function deriveTargetPrice(
	latestPrice: number,
	resistanceLevel: number | null,
	minDistance: number,
): number | null {
	if (!(latestPrice > 0)) return null;
	// Baseline: 3% above entry for 2:1 R:R (was 4%)
	const baseline = latestPrice * 1.03;
	if (resistanceLevel === null) {
		return baseline;
	}
	// Use resistance but cap at 5% above entry to keep targets achievable
	const maxTarget = latestPrice * 1.05;
	const candidate = Math.min(Math.max(resistanceLevel, baseline), maxTarget);
	
	return candidate > latestPrice ? candidate : baseline;
}

function historyDurationSec(
	timestamps: number[],
	sampleCount: number,
): number {
	if (timestamps.length < 2 || sampleCount <= 1) return 0;
	const end = timestamps.at(-1) ?? 0;
	const startIndex = Math.max(0, timestamps.length - sampleCount);
	const start = timestamps[startIndex] ?? end;
	if (!end || !start || end <= start) return 0;
	return (end - start) / 1000;
}
