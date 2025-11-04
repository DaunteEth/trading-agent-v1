import { api } from "../../convex/_generated/api";
import { getConvexClient } from "../lib/convex-client";
import { config } from "../lib/config";

export interface AdaptiveParameters {
	momentumBuyThreshold?: number;
	momentumSellThreshold?: number;
	volatilityFloor?: number;
	minRiskReward?: number;
	supportPercentile?: number;
	resistancePercentile?: number;
}

export interface MarketRegime {
	type: "trending" | "ranging" | "high_volatility" | "low_volatility";
	confidence: number;
}

export interface PerformanceMetrics {
	winRate: number;
	avgPnl: number;
	trades: number;
	lookbackHours: number;
}

/**
 * Adaptive strategy module that learns from trade outcomes and adjusts parameters.
 * Provides recommendations for strategy parameter adjustments based on recent performance.
 */
export class AdaptiveStrategy {
	private readonly convex = getConvexClient();
	private readonly minTradesForAdaptation = 10;
	private readonly lookbackHours = 24;

	/**
	 * Get adaptive parameters for a coin.
	 * First checks if params exist in strategyParams table (from AI or manual adjustments),
	 * otherwise computes from recent performance.
	 */
	async getAdaptiveParameters(coin: string): Promise<AdaptiveParameters> {
		try {
			// First, check if there are stored adaptive params (from AI chat or manual adjustments)
			const storedParams = await this.convex.query(
				api.strategyParams.getLatestParams.getLatestParams,
				{ coin },
			);

			if (storedParams && storedParams.params) {
				// Use stored params if they exist
				console.log(`[AdaptiveStrategy] Using stored params for ${coin}: volatilityFloor=${storedParams.params.volatilityFloor}`);
				return storedParams.params;
			}

			// Otherwise, compute from performance
			const performance = await this.convex.query(
				api.market.getHistoricalPerformance.getHistoricalPerformance,
				{
					coin,
					lookbackHours: this.lookbackHours,
					minTrades: this.minTradesForAdaptation,
				},
			);

			if (performance.totalTrades < this.minTradesForAdaptation) {
				return this.getDefaultParameters();
			}

			return this.computeAdaptiveParameters(performance);
		} catch (error) {
			console.warn(`[AdaptiveStrategy] Failed to get adaptive parameters for ${coin}:`, error);
			return this.getDefaultParameters();
		}
	}

	/**
	 * Compute adaptive parameters based on performance metrics.
	 */
	private computeAdaptiveParameters(
		performance: Awaited<
			ReturnType<
				typeof this.convex.query<
					typeof api.market.getHistoricalPerformance.getHistoricalPerformance
				>
			>
		>,
	): AdaptiveParameters {
		const params: AdaptiveParameters = {};
		const winRate = performance.winRate;
		const avgPnl = performance.avgTradePnl;
		const avgVolatility = performance.avgVolatility;

		// Adjust momentum thresholds based on win rate
		if (winRate < 0.4) {
			// Low win rate - tighten thresholds (require stronger momentum)
			params.momentumBuyThreshold = config.strategy.minRiskReward * 0.0002; // Higher threshold
			params.momentumSellThreshold = -config.strategy.minRiskReward * 0.0002;
		} else if (winRate > 0.6) {
			// High win rate - can relax thresholds slightly
			params.momentumBuyThreshold = config.strategy.minRiskReward * 0.00015; // Lower threshold
			params.momentumSellThreshold = -config.strategy.minRiskReward * 0.00015;
		}

		// Adjust volatility floor based on market conditions
		if (avgVolatility > 0.0006) {
			// High volatility - raise floor to avoid choppy markets
			params.volatilityFloor = Math.max(
				config.strategy.volatilityFloor,
				avgVolatility * 0.8,
			);
		} else if (avgVolatility < 0.0002) {
			// Low volatility - lower floor to capture more opportunities
			params.volatilityFloor = Math.max(
				config.strategy.volatilityFloor * 0.7,
				0.0001,
			);
		}

		// Adjust risk/reward threshold based on performance
		if (avgPnl < 0) {
			// Negative PnL - require higher risk/reward
			params.minRiskReward = Math.max(
				config.strategy.minRiskReward,
				config.strategy.minRiskReward * 1.2,
			);
		} else if (avgPnl > 0 && winRate > 0.55) {
			// Good performance - can accept slightly lower risk/reward
			params.minRiskReward = Math.max(
				config.strategy.minRiskReward * 0.9,
				1.5,
			);
		}

		// Adjust support/resistance percentiles based on market conditions
		if (avgVolatility > 0.0008) {
			// High volatility - widen percentiles for more conservative levels
			params.supportPercentile = Math.min(
				config.strategy.supportPercentile * 1.2,
				0.3,
			);
			params.resistancePercentile = Math.max(
				config.strategy.resistancePercentile * 0.95,
				0.7,
			);
		}

		return params;
	}

	/**
	 * Get default parameters (from config).
	 */
	private getDefaultParameters(): AdaptiveParameters {
		return {
			momentumBuyThreshold: undefined, // Use config defaults
			momentumSellThreshold: undefined,
			volatilityFloor: undefined,
			minRiskReward: undefined,
			supportPercentile: undefined,
			resistancePercentile: undefined,
		};
	}

	/**
	 * Store adaptive parameters in Convex for persistence and analysis.
	 */
	async storeAdaptiveParameters(
		coin: string,
		params: AdaptiveParameters,
		performance: PerformanceMetrics,
		regime?: MarketRegime,
	): Promise<void> {
		try {
			await this.convex.mutation(
				api.strategyParams.upsertParams.upsertParams,
				{
					coin,
					timestamp: Date.now(),
					params: {
						momentumBuyThreshold: params.momentumBuyThreshold,
						momentumSellThreshold: params.momentumSellThreshold,
						volatilityFloor: params.volatilityFloor,
						minRiskReward: params.minRiskReward,
						supportPercentile: params.supportPercentile,
						resistancePercentile: params.resistancePercentile,
					},
					performance,
					regime: regime?.type,
				},
			);
		} catch (error) {
			console.warn(`[AdaptiveStrategy] Failed to store parameters for ${coin}:`, error);
		}
	}

	/**
	 * Detect market regime based on recent performance and volatility.
	 */
	async detectRegime(coin: string): Promise<MarketRegime | null> {
		try {
			const performance = await this.convex.query(
				api.market.getHistoricalPerformance.getHistoricalPerformance,
				{
					coin,
					lookbackHours: 6, // Shorter lookback for regime detection
					minTrades: 5,
				},
			);

			if (performance.totalTrades < 5) {
				return null;
			}

			const avgVolatility = performance.avgVolatility;
			const winRate = performance.winRate;

			// Determine regime
			let type: "trending" | "ranging" | "high_volatility" | "low_volatility";
			let confidence = 0.5;

			if (avgVolatility > 0.0008) {
				type = "high_volatility";
				confidence = Math.min(0.9, avgVolatility / 0.001);
			} else if (avgVolatility < 0.0002) {
				type = "low_volatility";
				confidence = Math.min(0.9, (0.0002 - avgVolatility) / 0.0002);
			} else if (winRate > 0.6 || winRate < 0.4) {
				// Strong directional bias suggests trending
				type = "trending";
				confidence = Math.abs(winRate - 0.5) * 2; // 0.5 -> 0 conf, 0/1 -> 1 conf
			} else {
				// Neutral win rate suggests ranging
				type = "ranging";
				confidence = 1 - Math.abs(winRate - 0.5) * 2;
			}

			return { type, confidence };
		} catch (error) {
			console.warn(`[AdaptiveStrategy] Failed to detect regime for ${coin}:`, error);
			return null;
		}
	}

	/**
	 * Get latest adaptive parameters from Convex.
	 */
	async getStoredParameters(coin: string): Promise<AdaptiveParameters | null> {
		try {
			const params = await this.convex.query(
				api.strategyParams.getLatestParams.getLatestParams,
				{ coin },
			);
			return params?.params ?? null;
		} catch (error) {
			console.warn(`[AdaptiveStrategy] Failed to get stored parameters for ${coin}:`, error);
			return null;
		}
	}
}

export const adaptiveStrategy = new AdaptiveStrategy();

