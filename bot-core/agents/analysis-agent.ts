import { Agent, tool } from "@openai/agents";
import { z } from "zod";
import { api } from "../../convex/_generated/api";
import { getConvexClient } from "../lib/convex-client";
import { adaptiveStrategy } from "../analysis/adaptive-strategy";
import { config } from "../lib/config";

export const analysisAgent = new Agent({
	name: "PerformanceAnalysisAgent",
	model: "gpt-4.1",
	instructions: `You are a specialized performance analysis agent for the Hyperliquid trading bot.

Your mission: Maximize risk-adjusted returns by analyzing trade performance and recommending strategy adjustments.

Your role:
1. Analyze recent trade performance across all pairs (BTC, ETH, SOL, BNB, SUI, LINK, ZEC, HYPE)
2. Identify patterns in wins/losses, stop-hit rates, target-hit rates
3. Recommend strategy parameter adjustments to improve performance
4. Consider market regime (trending vs ranging, high vs low volatility)
5. Apply adjustments when confident they will improve risk-adjusted returns

Available Parameters to Modify:
- minRiskReward: Minimum risk/reward ratio (current: ${config.strategy.minRiskReward})
- volatilityFloor: Minimum volatility to trade (current: ${config.strategy.volatilityFloor})
- supportPercentile: Stop level percentile (current: ${config.strategy.supportPercentile})
- resistancePercentile: Target level percentile (current: ${config.strategy.resistancePercentile})
- momentumBuyThreshold: Momentum required for BUY
- momentumSellThreshold: Momentum required for SELL

Guidelines:
- Only adjust if you have >= 10 trades for a coin
- Prioritize stop-hit reduction if > 70%
- Prioritize target-hit increase if < 20%
- Consider per-coin customization (volatile assets need wider stops)
- Always explain your reasoning with specific metrics

Output Format:
- "Analysis: <summary>"
- "Recommendations: <list of parameter changes>"
- "Confidence: <HIGH|MEDIUM|LOW>"
- If HIGH confidence and improvement expected > 10%, apply changes`,

	tools: [
		tool({
			name: "get_performance_summary",
			description: "Get comprehensive performance metrics across all traded pairs",
			parameters: z.object({
				lookbackHours: z.number().optional().describe("Hours to look back (default: 24)"),
			}),
			execute: async ({ lookbackHours }) => {
				const convex = getConvexClient();
				const since = lookbackHours
					? Date.now() - lookbackHours * 60 * 60 * 1000
					: undefined;

				const [metrics, stopTargetMetrics, tradeMetrics] = await Promise.all([
					convex.query(api.dashboard.getPerformanceMetrics.getPerformanceMetrics, {
						sinceTs: since,
					}),
					convex.query(api.analytics.getStopTargetMetrics.getStopTargetMetrics, {
						sinceTs: since,
					}),
					convex.query(api.analytics.getTradeMetrics.getTradeMetrics, { sinceTs: since }),
				]);

				return {
					overall: metrics,
					stopTarget: stopTargetMetrics,
					byCoin: tradeMetrics.byCoin,
					activeParams: {
						minRiskReward: config.strategy.minRiskReward,
						volatilityFloor: config.strategy.volatilityFloor,
						supportPercentile: config.strategy.supportPercentile,
						resistancePercentile: config.strategy.resistancePercentile,
					},
				};
			},
		}),

		tool({
			name: "get_coin_performance",
			description: "Get detailed performance for a specific coin",
			parameters: z.object({
				coin: z.enum(["BTC", "ETH", "SOL", "BNB", "SUI", "LINK", "ZEC", "HYPE"]),
				lookbackHours: z.number().optional(),
			}),
			execute: async ({ coin, lookbackHours }) => {
				const convex = getConvexClient();
				const result = await convex.query(
					api.market.getHistoricalPerformance.getHistoricalPerformance,
					{
						coin,
						lookbackHours: lookbackHours ?? 24,
						minTrades: 1,
					},
				);

				// Get current adaptive params
				const storedParams = await convex.query(
					api.strategyParams.getLatestParams.getLatestParams,
					{ coin },
				);

				return {
					performance: result,
					currentAdaptiveParams: storedParams?.params ?? null,
					regime: storedParams?.regime ?? null,
				};
			},
		}),

		tool({
			name: "apply_strategy_adjustment",
			description: "Apply strategy parameter adjustments for a specific coin",
			parameters: z.object({
				coin: z.enum(["BTC", "ETH", "SOL", "BNB", "SUI", "LINK", "ZEC", "HYPE"]),
				minRiskReward: z.number().optional().describe("Min R:R ratio (1.5-3.0)"),
				volatilityFloor: z.number().optional().describe("Min volatility (0.0001-0.001)"),
				supportPercentile: z.number().optional().describe("Stop percentile (0.1-0.3)"),
				resistancePercentile: z.number().optional().describe("Target percentile (0.7-0.9)"),
				momentumBuyThreshold: z.number().optional(),
				momentumSellThreshold: z.number().optional(),
				rationale: z.string().describe("Why you're making this adjustment"),
			}),
			execute: async ({ coin, rationale, ...params }) => {
				const convex = getConvexClient();

				// Get current performance to log with params
				const performance = await convex.query(
					api.market.getHistoricalPerformance.getHistoricalPerformance,
					{ coin, lookbackHours: 24, minTrades: 1 },
				);

				const regime = await adaptiveStrategy.detectRegime(coin);

				await adaptiveStrategy.storeAdaptiveParameters(
					coin,
					params,
					{
						winRate: performance.winRate,
						avgPnl: performance.avgTradePnl,
						trades: performance.totalTrades,
						lookbackHours: performance.lookbackHours,
					},
					regime ?? undefined,
				);

				return {
					success: true,
					message: `Applied adjustments to ${coin}: ${rationale}`,
					params,
					performance: {
						winRate: performance.winRate,
						avgPnl: performance.avgTradePnl,
						totalTrades: performance.totalTrades,
					},
				};
			},
		}),
	],
});

