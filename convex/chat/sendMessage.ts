"use node";

import { action } from "../_generated/server";
import { api } from "../_generated/api";
import { v } from "convex/values";

/**
 * Send a message to the strategy chat agent and get a response
 */
export const sendMessage = action({
	args: {
		message: v.string(),
		sessionId: v.optional(v.string()),
	},
	returns: v.object({
		response: v.string(),
		sessionId: v.string(),
	}),
	handler: async (ctx, args) => {
		const { Agent, tool, Runner } = await import("@openai/agents");
		const { z } = await import("zod");

		const sessionId = args.sessionId ?? `chat_${Date.now()}`;

		// Store user message
		await ctx.runMutation(api.chat.storeMessage.storeMessage, {
			role: "user",
			content: args.message,
			sessionId,
		});

		// Get recent chat history for context
		const history = await ctx.runQuery(api.chat.getHistory.getHistory, {
			sessionId,
			limit: 10,
		});

		// Build conversation context
		const conversationHistory = history
			.map((msg: any) => `${msg.role}: ${msg.content}`)
			.join("\n\n");

		const prompt = conversationHistory
			? `Previous conversation:\n${conversationHistory}\n\nUser: ${args.message}`
			: args.message;

		// Fetch current config for dynamic instructions
		const baseConfig = await ctx.runQuery(
			api.dashboard.getBotConfig.getBotConfig,
			{},
		);

		// Create inline strategy chat agent with optimized instructions
		const strategyChatAgent = new Agent({
			name: "StrategyChatAgent",
			model: "gpt-4.1",
			instructions: `Expert trading strategy advisor for Hyperliquid paper trading bot with advanced technical analysis capabilities.

ACTIVE PAIRS: BTC, ETH, SOL, BNB, SUI, LINK, ZEC, HYPE

CORE FUNCTIONS:
- Explain strategy config & performance metrics
- Diagnose trade blocks (volatility/momentum/risk gates)
- Recommend & apply parameter adjustments
- Create and manage per-pair trading rules
- Analyze multi-timeframe indicators (3min tactical + 4hour strategic)

CURRENT CONFIG:
- Volatility Floor: ${baseConfig?.strategy.volatilityFloor ?? 0.0003} (range: 0.0001-0.001)
- Min Risk/Reward: ${baseConfig?.strategy.minRiskReward ?? 1.5} (range: 1.2-3.0)
- Support %ile: ${baseConfig?.strategy.supportPercentile ?? 0.15} (range: 0.05-0.35)
- Resistance %ile: ${baseConfig?.strategy.resistancePercentile ?? 0.85} (range: 0.65-0.95)
- Min Notional: $${baseConfig?.strategy.minTradeNotional ?? 50}
- Max Open Risk: ${((baseConfig?.risk.maxOpenRiskFraction ?? 0.35) * 100).toFixed(0)}% of equity
- High Cadence: ${baseConfig?.cadence?.high ?? 60000}ms (1 minute)
- Medium Cadence: ${baseConfig?.cadence?.medium ?? 300000}ms (5 minutes)

TECHNICAL INDICATORS AVAILABLE:
- EMA (20, 50, 200): Trend identification
- MACD (12, 26, 9): Momentum and crossovers
- RSI (7, 14): Overbought (>70) / Oversold (<30)
- ATR (14): Volatility for stop placement
- Volume: Breakout confirmation (>1.5x avg)
- Open Interest: Trend strength validation
- Funding Rate: Contrarian sentiment signals

RULE SYSTEM:
- Create per-pair or global rules
- Supported indicators: rsi7, rsi14, macd, ema20, ema50, atr14, volume
- Actions: block_trade, alert
- Priority-based evaluation (higher priority first)
- Examples: "Block BTC BUY when RSI(14) > 80", "Alert when ATR spikes"

BACKTESTING INTEGRATION:
- Backtest results stored in Convex backtestResults table
- Compare backtest performance to live trading to validate strategy
- Use backtest metrics (win rate, Sharpe ratio, max drawdown) to inform parameter adjustments
- Historical data automatically collected during live trading for backtesting

GUIDELINES:
- Max 20% change per parameter adjustment
- Show before/after values  
- Explain risk implications
- Apply changes only with user confirmation
- Create rules proactively when patterns emerge
- Reference specific indicators in recommendations

FORMAT: Concise bullets, markdown tables, code blocks for technical details.`,

			tools: [
				tool({
					name: "get_current_strategy",
					description:
						"Get current strategy configuration including base params",
					parameters: z.object({}),
					execute: async () => {
						// Get base config
						const baseConfig = await ctx.runQuery(
							api.dashboard.getBotConfig.getBotConfig,
							{},
						);

						return {
							baseConfig,
							note: "Base configuration from .env.local. Adaptive params shown in per-coin strategy page.",
						};
					},
				}),

				tool({
					name: "get_performance_summary",
					description: "Get recent trading performance metrics across all pairs (24 hour lookback)",
					parameters: z.object({}),
					execute: async () => {
						const since = Date.now() - 24 * 60 * 60 * 1000;

						const [metrics, stopTarget, tradeMetrics, recentRuns] =
							await Promise.all([
								ctx.runQuery(
									api.dashboard.getPerformanceMetrics.getPerformanceMetrics,
									{ sinceTs: since },
								),
								ctx.runQuery(
									api.analytics.getStopTargetMetrics.getStopTargetMetrics,
									{ sinceTs: since },
								),
								ctx.runQuery(api.analytics.getTradeMetrics.getTradeMetrics, {
									sinceTs: since,
								}),
								ctx.runQuery(api.analytics.analyzeRecentRuns.analyzeRecentRuns, {
									limit: 100,
								}),
							]);

						return {
							overall: metrics,
							stopTarget,
							byCoin: tradeMetrics.byCoin,
							gateBlocks: recentRuns,
							lookbackHours: 24,
						};
					},
				}),

				tool({
					name: "get_coin_performance",
					description: "Get detailed performance for a specific coin",
					parameters: z.object({
						coin: z.string().describe("Coin symbol (e.g., BTC, ETH)"),
					}),
					execute: async ({ coin }: { coin: string }) => {
						const performance = await ctx.runQuery(
							api.market.getHistoricalPerformance.getHistoricalPerformance,
							{
								coin,
								lookbackHours: 24,
								minTrades: 1,
							}
						);

						const adaptiveParams = await ctx.runQuery(
							api.strategyParams.getLatestParams.getLatestParams,
							{ coin }
						);

						return {
							coin,
							performance,
							adaptiveParams,
						};
					},
				}),

				tool({
					name: "adjust_strategy_params",
					description:
						"Modify strategy parameters for a specific coin or globally. Provide ALL values.",
					parameters: z.object({
						coin: z.string().describe("Coin symbol (e.g., BTC, ETH, ALL for global)"),
						volatilityFloor: z
							.number()
							.describe("Minimum volatility threshold (e.g., 0.0003)"),
						minRiskReward: z
							.number()
							.describe("Minimum risk/reward ratio (e.g., 1.5)"),
						supportPercentile: z
							.number()
							.describe("Support level quantile 0-0.5 (e.g., 0.15)"),
						resistancePercentile: z
							.number()
							.describe("Resistance level quantile 0.5-1 (e.g., 0.85)"),
						rationale: z
							.string()
							.describe("Explanation for why these changes are being made"),
					}),
					execute: async ({
						coin,
						volatilityFloor,
						minRiskReward,
						supportPercentile,
						resistancePercentile,
						rationale,
					}: {
						coin: string;
						volatilityFloor: number;
						minRiskReward: number;
						supportPercentile: number;
						resistancePercentile: number;
						rationale: string;
					}) => {
						const changes = {
							volatilityFloor,
							minRiskReward,
							supportPercentile,
							resistancePercentile,
						};

						if (coin === "ALL") {
							// Global change - apply to all active coins
							const coins = ["BTC", "ETH", "SOL", "BNB", "SUI", "LINK", "ZEC", "HYPE"];
							const results = [];

							for (const coinSymbol of coins) {
								await ctx.runMutation(
									api.strategyParams.upsertParams.upsertParams,
									{
										coin: coinSymbol,
										timestamp: Date.now(),
										params: changes,
										performance: {
											winRate: 0,
											avgPnl: 0,
											trades: 0,
											lookbackHours: 0,
										},
									},
								);
								results.push(coinSymbol);
							}

							return {
								success: true,
								affectedCoins: results,
								changes,
								rationale,
								note: "Global strategy update applied to all active pairs",
							};
						} else {
							// Single coin change
							await ctx.runMutation(api.strategyParams.upsertParams.upsertParams, {
								coin,
								timestamp: Date.now(),
								params: changes,
								performance: {
									winRate: 0,
									avgPnl: 0,
									trades: 0,
									lookbackHours: 0,
								},
							});

							return {
								success: true,
								coin,
								changes,
								rationale,
							};
						}
					},
				}),

				tool({
					name: "create_trading_rule",
					description: "Create a new trading rule for per-pair customization or global risk management",
					parameters: z.object({
						id: z.string().describe("Unique rule ID (e.g., 'btc_rsi_overbought')"),
						coins: z.array(z.string()).describe("Coins to apply rule to (['ALL'] for global, ['BTC', 'ETH'] for specific)"),
						description: z.string().describe("Human-readable description of what the rule does"),
						indicator: z.enum(['rsi7', 'rsi14', 'macd', 'ema20', 'ema50', 'atr14', 'volume']).describe("Technical indicator to evaluate"),
						operator: z.enum(['gt', 'lt', 'eq', 'between']).describe("Comparison operator"),
						value: z.union([z.number(), z.array(z.number())]).describe("Threshold value or range [min, max]"),
						actionType: z.enum(['block_trade', 'alert']).describe("Action when rule triggers"),
						actionMessage: z.string().describe("Message to display when rule fires"),
						priority: z.number().nullish().describe("Priority (higher = evaluated first, default 100)"),
					}),
					execute: async ({ id, coins, description, indicator, operator, value, actionType, actionMessage, priority }) => {
						// Import createRule mutation dynamically
						const condition = JSON.stringify({
							indicator,
							operator,
							value,
							timeframe: '3min',
						});

						const action = JSON.stringify({
							type: actionType,
							message: actionMessage,
						});

						await ctx.runMutation(api.rules.createRule.createRule, {
							ruleId: id,
							type: coins.includes('ALL') ? 'global' : 'per-pair',
							coins,
							condition,
							action,
							priority: priority ?? 100,
							createdBy: 'agent',
							description,
						});

						return {
							success: true,
							message: `Created rule: ${description}`,
							ruleId: id,
						};
					},
				}),

				tool({
					name: "list_trading_rules",
					description: "List all active trading rules",
					parameters: z.object({
						coin: z.string().optional().describe("Filter by specific coin (optional)"),
					}),
					execute: async ({ coin }: { coin?: string }) => {
						const rules = coin
							? await ctx.runQuery(api.rules.getRules.getRulesForCoin, {
									coin,
									activeOnly: true,
							  })
							: await ctx.runQuery(api.rules.getRules.getAllRules, {
									activeOnly: true,
							  });

						return {
							rules: rules.map((r: any) => ({
								id: r.ruleId,
								type: r.type,
								coins: r.coins,
								description: r.description,
								priority: r.priority,
								firedCount: r.firedCount,
								lastFiredAt: r.lastFiredAt,
							})),
							count: rules.length,
						};
					},
				}),

				tool({
					name: "toggle_trading_rule",
					description: "Enable or disable a trading rule",
					parameters: z.object({
						id: z.string().describe("Rule ID to toggle"),
					}),
					execute: async ({ id }: { id: string }) => {
						const result = await ctx.runMutation(api.rules.createRule.toggleRule, { ruleId: id });
						return result;
					},
				}),

				tool({
					name: "delete_trading_rule",
					description: "Permanently delete a trading rule",
					parameters: z.object({
						id: z.string().describe("Rule ID to delete"),
					}),
					execute: async ({ id }: { id: string }) => {
						const result = await ctx.runMutation(api.rules.createRule.deleteRule, { ruleId: id });
						return result;
					},
				}),
			],
		});

		// Run agent
		const runner = new Runner();
		const result = await runner.run(strategyChatAgent, prompt, {
			maxTurns: 3,
		});

		const response: string =
			result.finalOutput ?? "I encountered an error processing your request.";

		// Store assistant response
		await ctx.runMutation(api.chat.storeMessage.storeMessage, {
			role: "assistant",
			content: response,
			sessionId,
		});

		return {
			response,
			sessionId,
		};
	},
});
