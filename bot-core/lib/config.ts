import "dotenv/config";
import { config as loadEnv } from "dotenv";

loadEnv({ path: ".env.local", override: false });

const requiredEnv = [
	"OPENAI_API_KEY",
	"CONVEX_URL",
	"CONVEX_DEPLOYMENT",
] as const;

type RequiredEnv = (typeof requiredEnv)[number];

function getEnv(key: RequiredEnv): string {
	const value = process.env[key];
	if (!value) {
		throw new Error(`Missing required environment variable: ${key}`);
	}
	return value;
}

function parseNumber(value: string | undefined, fallback: number): number {
	if (!value) return fallback;
	const parsed = Number(value);
	return Number.isFinite(parsed) ? parsed : fallback;
}

function parseSymbolNumberMap(
	value: string | undefined,
	defaults: Record<string, number>,
): Record<string, number> {
	if (!value) {
		return { ...defaults };
	}
	const entries = value
		.split(",")
		.map((entry) => entry.trim())
		.filter(Boolean)
		.map((pair) => {
			const [symbol, rawLimit] = pair.split(":").map((part) => part.trim());
			const limit = Number(rawLimit);
			if (!symbol || !Number.isFinite(limit)) {
				return null;
			}
			return [symbol.toUpperCase(), limit] as const;
		})
		.filter((entry): entry is readonly [string, number] => Boolean(entry));

	const result: Record<string, number> = { ...defaults };
	for (const [symbol, limit] of entries) {
		result[symbol] = limit;
	}
	return result;
}

const DEFAULT_MAX_UNITS_BY_SYMBOL: Record<string, number> = {
	BTC: 0.05,
	ETH: 0.2,
	SOL: 0.6,
	SUI: 1.0,
	LINK: 0.6,
	ZEC: 0.6,
	HYPE: 0.7,
	BNB: 0.2,
	DEFAULT: Number.POSITIVE_INFINITY,
};

/**
 * Consolidated risk limit constants - single source of truth
 * Used across executor, strategy tools, and orchestrator
 */
export const RISK_LIMITS = {
	ADVISORY_THRESHOLD: 0.35, // 35% - advisory gate threshold (warns but doesn't block)
	HARD_SAFETY_LIMIT: 0.40,  // 40% - absolute executor block (cannot override)
} as const;

export const config = {
	openAiApiKey: getEnv("OPENAI_API_KEY"),
	decisionModel: process.env.OPENAI_DECISION_MODEL ?? "gpt-4.1",
	analysisModel: process.env.OPENAI_ANALYSIS_MODEL ?? "gpt-4.1-mini",
	convexUrl: getEnv("CONVEX_URL"),
	convexDeployment: getEnv("CONVEX_DEPLOYMENT"),
	hyperliquidWsUrl:
		process.env.HYPERLIQUID_WS_URL ?? "wss://api.hyperliquid.xyz/ws", // Mainnet default
	hyperliquidRestUrl:
		process.env.HYPERLIQUID_REST_URL ?? "https://api.hyperliquid.xyz",
	hyperliquid: {
		privateKey: process.env.HYPERLIQUID_PRIVATE_KEY,
		walletAddress: process.env.HYPERLIQUID_WALLET_ADDRESS,
		isTestnet: process.env.HYPERLIQUID_TESTNET === "true", // Explicit opt-in for testnet
		testnetPrivateKey: process.env.HYPERLIQUID_TESTNET_PRIVATE_KEY,
		testnetWalletAddress: process.env.HYPERLIQUID_TESTNET_WALLET_ADDRESS,
	},
	paperBaseCurrency: process.env.PAPER_BASE_CURRENCY ?? "USDC",
	paperStartingBalance: parseNumber(
		process.env.PAPER_STARTING_BALANCE,
		1000,
	),
	risk: {
		maxPositionPct: parseNumber(process.env.RISK_MAX_POSITION_PCT, 0.2),
		maxNotional: parseNumber(process.env.RISK_MAX_NOTIONAL, 5_000),
		maxOpenRiskFraction: parseNumber(
			process.env.RISK_MAX_OPEN_RISK_FRACTION,
			0.35,
		),
		sellFlattenFraction: Math.min(
			1,
			Math.max(
				0,
				parseNumber(process.env.RISK_SELL_FLATTEN_FRACTION, 0.75),
			),
		),
		maxUnitsBySymbol: parseSymbolNumberMap(
			process.env.RISK_MAX_UNITS_BY_SYMBOL,
			DEFAULT_MAX_UNITS_BY_SYMBOL,
		),
	},
	strategy: {
		volatilityFloor: parseNumber(
			process.env.STRATEGY_VOLATILITY_FLOOR,
			0.0003,
		),
		minSamples: parseNumber(process.env.STRATEGY_MIN_SAMPLES, 60),
		sellFullExitMomentumLong: parseNumber(
			process.env.STRATEGY_SELL_FULL_EXIT_MOMENTUM_LONG,
			0.001,
		),
		minLotSize: parseNumber(process.env.STRATEGY_MIN_LOT_SIZE, 0.1),
		supportResistanceLookbackSamples: parseNumber(
			process.env.STRATEGY_SR_LOOKBACK_SAMPLES,
			240,
		),
		supportPercentile: Math.min(
			0.5,
			Math.max(
				0,
				Number(process.env.STRATEGY_SUPPORT_PERCENTILE ?? "0.15"),
			),
		),
		resistancePercentile: Math.max(
			0.5,
			Math.min(
				1,
				Number(process.env.STRATEGY_RESISTANCE_PERCENTILE ?? "0.85"),
			),
		),
		minRiskReward: parseNumber(process.env.STRATEGY_MIN_RISK_REWARD, 1.5),
		minRiskDistancePct: parseNumber(
			process.env.STRATEGY_MIN_RISK_DISTANCE_PCT,
			0.0005,
		),
		minTradeNotional: parseNumber(
			process.env.STRATEGY_MIN_TRADE_NOTIONAL,
			50,
		),
		targetTradeNotional: parseNumber(
			process.env.STRATEGY_TARGET_TRADE_NOTIONAL,
			200,
		),
		// Cooldown prevents rapid flip-flopping between BUY/SELL
		// High cadence: 45s (0.75x of 60s interval)
		// Medium cadence: 240s (0.8x of 300s interval)
		cooldownHighMs: parseNumber(process.env.STRATEGY_COOLDOWN_HIGH_MS, 45_000),
		cooldownMediumMs: parseNumber(process.env.STRATEGY_COOLDOWN_MEDIUM_MS, 240_000),
		// Staleness tolerance for market quotes
		// Increased from 5s to 15s to handle WebSocket queue processing delays
		staleThresholdMs: parseNumber(process.env.STRATEGY_STALE_THRESHOLD_MS, 15_000),
	},
	latencyAlertThresholdMs: parseNumber(
		process.env.LATENCY_ALERT_THRESHOLD_MS,
		1500,
	),
	enableParallelWorkflow: process.env.ENABLE_PARALLEL_WORKFLOW !== "false",
	historicalWarmupHours: parseNumber(process.env.HISTORICAL_WARMUP_HOURS, 24),
};
