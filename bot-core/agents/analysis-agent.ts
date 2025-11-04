import { Agent, tool } from "@openai/agents";
import { z } from "zod";
import { api } from "../../convex/_generated/api";
import { getConvexClient } from "../lib/convex-client";
import { adaptiveStrategy } from "../analysis/adaptive-strategy";
import { config } from "../lib/config";

export const analysisAgent = new Agent({
	name: "PerformanceAnalysisAgent",
	model: "gpt-4.1",
	instructions: `You are a specialized performance analysis agent for the Hyperliquid trading bot with advanced technical indicator analysis capabilities.

Your mission: Maximize risk-adjusted returns by analyzing trade performance, technical indicator effectiveness, and recommending strategy adjustments.

Your role:
1. Analyze recent trade performance across all pairs (BTC, ETH, SOL, BNB, SUI, LINK, ZEC, HYPE)
2. Identify patterns in wins/losses, stop-hit rates, target-hit rates
3. Evaluate which technical indicators (EMA, MACD, RSI, ATR, volume) predicted successful trades
4. Recommend strategy parameter adjustments to improve performance
5. Consider market regime (trending vs ranging, high vs low volatility)
6. Apply adjustments when confident they will improve risk-adjusted returns
7. Analyze backtest results to validate strategy changes before applying to live trading
8. Compare backtest performance to live trading performance to identify discrepancies

TECHNICAL INDICATOR ANALYSIS:
- Evaluate indicator effectiveness: Did EMA crossovers predict winning trades? Did RSI extremes signal good entries?
- Identify false signals: Which indicators generated losing trades?
- Recommend indicator threshold adjustments based on results
- Consider multi-timeframe alignment: Were wins correlated with 3min + 4hour alignment?

Available Parameters to Modify:
- minRiskReward: Minimum risk/reward ratio (current: ${config.strategy.minRiskReward})
- volatilityFloor: Minimum volatility to trade (current: ${config.strategy.volatilityFloor})
- supportPercentile: Stop level percentile (current: ${config.strategy.supportPercentile})
- resistancePercentile: Target level percentile (current: ${config.strategy.resistancePercentile})
- momentumBuyThreshold: Momentum required for BUY
- momentumSellThreshold: Momentum required for SELL

New Capabilities:
- Analyze which timeframe (3min vs 4hour) has better predictive power
- Recommend indicator-specific thresholds (e.g., "RSI oversold should be < 25 for BTC")
- Suggest volume confirmation requirements based on breakout success rates
- Consider funding rate patterns in win/loss analysis

Guidelines:
- Only adjust if you have >= 10 trades for a coin
- Prioritize stop-hit reduction if > 70%
- Prioritize target-hit increase if < 20%
- Consider per-coin customization (volatile assets need wider stops, different RSI thresholds)
- Recommend indicator threshold changes if patterns emerge
- Always explain your reasoning with specific metrics and indicator performance

BACKTESTING INTEGRATION:
- Use get_backtest_results to analyze historical strategy performance
- Compare backtest metrics (win rate, Sharpe ratio, max drawdown) to live trading
- Validate parameter adjustments using backtest data before applying live
- Identify periods where strategy performed well vs poorly in backtests
- Use backtest-to-live comparison to detect overfitting or data quality issues

Output Format:
- "Analysis: <summary with indicator performance>"
- "Indicator Effectiveness: <which indicators predicted wins/losses>"
- "Backtest Context: <backtest metrics if available, comparison to live>"
- "Recommendations: <list of parameter changes with indicator rationale>"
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

		tool({
			name: "get_backtest_results",
			description: "Get backtest results for a specific coin or list all backtests",
			parameters: z.object({
				coin: z.enum(["BTC", "ETH", "SOL", "BNB", "SUI", "LINK", "ZEC", "HYPE"]).optional(),
				limit: z.number().optional().describe("Number of recent backtests to return (default: 10)"),
			}),
			execute: async ({ coin, limit }) => {
				const convex = getConvexClient();
				const backtests = await convex.query(api.backtesting.listBacktests.listBacktests, {
					coin: coin ?? undefined,
					limit: limit ?? 10,
				});

				return {
					backtests: backtests.map((bt: any) => ({
						backtestId: bt.backtestId,
						coin: bt.coin,
						startDate: bt.startDate,
						endDate: bt.endDate,
						metrics: bt.metrics,
						createdAt: bt.createdAt,
					})),
					count: backtests.length,
				};
			},
		}),

		tool({
			name: "compare_backtest_to_live",
			description: "Compare backtest performance metrics to live trading performance for a coin",
			parameters: z.object({
				coin: z.enum(["BTC", "ETH", "SOL", "BNB", "SUI", "LINK", "ZEC", "HYPE"]),
				backtestId: z.string().optional().describe("Specific backtest ID to compare (default: most recent)"),
				lookbackHours: z.number().optional().describe("Hours of live trading to compare (default: 24)"),
			}),
			execute: async (args) => {
				const { coin, backtestId, lookbackHours } = args;
				const convex = getConvexClient();

				// Get backtest results
				let backtest: any = null;
				if (backtestId) {
					backtest = await convex.query(api.backtesting.getBacktest.getBacktest, { backtestId });
				} else {
					const backtests = await convex.query(api.backtesting.listBacktests.listBacktests, {
						coin,
						limit: 1,
					});
					if (backtests.length > 0) {
						backtest = await convex.query(api.backtesting.getBacktest.getBacktest, {
							backtestId: backtests[0].backtestId,
						});
					}
				}

				if (!backtest) {
					return {
						error: "No backtest found for comparison",
						coin,
					};
				}

				// Get live trading performance
				const since = lookbackHours
					? Date.now() - lookbackHours * 60 * 60 * 1000
					: Date.now() - 24 * 60 * 60 * 1000;

				const livePerformance = await convex.query(
					api.market.getHistoricalPerformance.getHistoricalPerformance,
					{
						coin,
						lookbackHours: Math.floor((Date.now() - since) / (60 * 60 * 1000)),
						minTrades: 1,
					},
				);

				return {
					coin,
					backtest: {
						period: {
							start: backtest.startDate,
							end: backtest.endDate,
						},
						metrics: backtest.metrics,
					},
					live: {
						period: {
							start: since,
							end: Date.now(),
						},
					metrics: {
						totalTrades: livePerformance.totalTrades,
						winRate: livePerformance.winRate,
						totalPnl: livePerformance.realizedPnl,
						avgTradePnl: livePerformance.avgTradePnl,
					},
				},
				comparison: {
					winRateDiff: livePerformance.winRate - backtest.metrics.winRate,
					pnlDiff: livePerformance.realizedPnl - backtest.metrics.totalPnl,
					tradeCountDiff: livePerformance.totalTrades - backtest.metrics.totalTrades,
					},
				};
			},
		}),
	],
});

