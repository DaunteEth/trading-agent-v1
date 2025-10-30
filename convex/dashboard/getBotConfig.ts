import { v } from "convex/values";
import { query } from "../_generated/server";

/**
 * Get bot configuration for display (read-only)
 */
export const getBotConfig = query({
	args: {},
	handler: async () => {
		// Return key config values for display
		// These are read from environment variables in the bot
		// This is a read-only view for the UI
		return {
			paperStartingBalance: parseFloatEnv(process.env.PAPER_STARTING_BALANCE ?? "1000", 1000),
			strategy: {
				volatilityFloor: parseFloatEnv(process.env.STRATEGY_VOLATILITY_FLOOR ?? "0.0003", 0.0003),
				minRiskReward: parseFloatEnv(process.env.STRATEGY_MIN_RISK_REWARD ?? "1.5", 1.5),
				minLotSize: parseFloatEnv(process.env.STRATEGY_MIN_LOT_SIZE ?? "0.1", 0.1),
				minSamples: parseFloatEnv(process.env.STRATEGY_MIN_SAMPLES ?? "60", 60),
				supportPercentile: parseFloatEnv(process.env.STRATEGY_SUPPORT_PERCENTILE ?? "0.20", 0.20),
				resistancePercentile: parseFloatEnv(process.env.STRATEGY_RESISTANCE_PERCENTILE ?? "0.80", 0.80),
				minTradeNotional: parseFloatEnv(process.env.STRATEGY_MIN_TRADE_NOTIONAL ?? "50", 50),
				targetTradeNotional: parseFloatEnv(process.env.STRATEGY_TARGET_TRADE_NOTIONAL ?? "200", 200),
			},
			risk: {
				maxOpenRiskFraction: parseFloatEnv(process.env.RISK_MAX_OPEN_RISK_FRACTION ?? "0.35", 0.35),
				maxNotional: parseFloatEnv(process.env.RISK_MAX_NOTIONAL ?? "1000", 1000),
			},
			cadence: {
				high: parseFloatEnv(process.env.HYPERLIQUID_HIGH_CADENCE_MS ?? "1000", 1000),
				medium: parseFloatEnv(process.env.HYPERLIQUID_MEDIUM_CADENCE_MS ?? "300000", 300000),
			},
		};
	},
});

function parseFloatEnv(value: string, fallback: number): number {
	const parsed = Number(value);
	return Number.isFinite(parsed) ? parsed : fallback;
}

