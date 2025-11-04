import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

export default defineSchema({
	trades: defineTable({
		ts: v.number(),
		coin: v.string(),
		side: v.union(v.literal("buy"), v.literal("sell")),
		size: v.number(),
		fillPrice: v.number(),
		latencyMs: v.number(),
		rationale: v.string(),
		filters: v.optional(v.string()),
		realizedPnl: v.optional(v.number()),
		positionSizeAfter: v.optional(v.number()),
		lotsAfter: v.optional(v.string()),
		cadence: v.optional(v.string()),
		balanceAfter: v.optional(v.number()),
		equityAfter: v.optional(v.number()),
		openRiskAfter: v.optional(v.number()),
		stopPrice: v.optional(v.number()),
		targetPrice: v.optional(v.number()),
		entryPrice: v.optional(v.number()),
		sessionId: v.optional(v.string()),
	})
		.index("by_coin_ts", ["coin", "ts"])
		.index("by_ts", ["ts"])
		.index("by_session", ["sessionId", "ts"]),
	analysisReports: defineTable({
		ts: v.number(),
		period: v.string(),
		metrics: v.object({
			trades: v.number(),
			wins: v.number(),
			losses: v.number(),
			pnl: v.number(),
			maxDrawdown: v.number(),
			avgLatencyMs: v.number(),
			utilization: v.number(),
		}),
		commentary: v.optional(v.string()),
	})
		.index("by_period", ["period", "ts"])
		.index("by_ts", ["ts"]),
	botState: defineTable({
		ts: v.number(),
		balance: v.number(),
		positions: v.record(
			v.string(),
			v.object({
				size: v.number(),
				avgEntryPrice: v.number(),
				lots: v.array(
					v.object({
						size: v.number(),
						price: v.number(),
						openedAt: v.number(),
					}),
				),
				stopPrice: v.optional(v.number()),
				targetPrice: v.optional(v.number()),
			}),
		),
		realizedPnl: v.number(),
		openRisk: v.number(),
		equity: v.number(),
		markPrices: v.record(v.string(), v.number()),
	}).index("by_ts", ["ts"]),
	agentRuns: defineTable({
		timestamp: v.number(),
		runId: v.string(),
		coin: v.string(),
		snapshot: v.string(),
		rationale: v.string(),
		toolCalls: v.array(
			v.object({
				name: v.string(),
				latencyMs: v.optional(v.number()),
				payload: v.optional(v.string()),
			}),
		),
		sessionId: v.optional(v.string()),
	})
		.index("by_timestamp", ["timestamp"])
		.index("by_session", ["sessionId", "timestamp"]),
	cadenceSummaries: defineTable({
		timestamp: v.number(),
		coin: v.string(),
		cadence: v.union(v.literal("high"), v.literal("medium")),
		decisions: v.number(),
		holds: v.number(),
		backpressure: v.object({
			level: v.union(
				v.literal("low"),
				v.literal("medium"),
				v.literal("high"),
			),
			warnings: v.number(),
			queueLength: v.optional(v.number()),
			dropsLastSecond: v.optional(v.number()),
		}),
		sessionId: v.optional(v.string()),
	})
		.index("by_coin_cadence_ts", ["coin", "cadence", "timestamp"])
		.index("by_ts", ["timestamp"])
		.index("by_session", ["sessionId", "timestamp"]),
	tickers: defineTable({
		symbol: v.string(),
		hyperliquidSymbol: v.string(),
		displayName: v.string(),
		active: v.boolean(),
		allowTrading: v.boolean(),
		listed: v.boolean(),
		resolvedSymbol: v.string(),
		subscriptions: v.object({
			trades: v.boolean(),
			bbo: v.boolean(),
			l2Book: v.optional(v.boolean()),
			candles: v.optional(v.boolean()),
		}),
		aliases: v.optional(v.array(v.string())),
		tags: v.optional(v.array(v.string())),
		metadata: v.optional(v.string()),
		createdAt: v.number(),
		updatedAt: v.number(),
	}).index("by_symbol", ["symbol"]),
	strategyParams: defineTable({
		coin: v.string(),
		timestamp: v.number(),
		params: v.object({
			momentumBuyThreshold: v.optional(v.number()),
			momentumSellThreshold: v.optional(v.number()),
			volatilityFloor: v.optional(v.number()),
			minRiskReward: v.optional(v.number()),
			supportPercentile: v.optional(v.number()),
			resistancePercentile: v.optional(v.number()),
		}),
		performance: v.object({
			winRate: v.number(),
			avgPnl: v.number(),
			trades: v.number(),
			lookbackHours: v.number(),
		}),
		regime: v.optional(
			v.union(
				v.literal("trending"),
				v.literal("ranging"),
				v.literal("high_volatility"),
				v.literal("low_volatility"),
			),
		),
	}).index("by_coin_ts", ["coin", "timestamp"]),
	botControl: defineTable({
		isRunning: v.boolean(),
		startedAt: v.number(),
		stoppedAt: v.optional(v.number()),
		sessionId: v.string(),
		pid: v.optional(v.number()), // Process ID for process verification
		lastHeartbeat: v.optional(v.number()), // Last heartbeat timestamp
	}).index("by_session", ["sessionId"]),
	botConfig: defineTable({
		ts: v.number(),
		paperStartingBalance: v.number(),
		strategy: v.object({
			volatilityFloor: v.number(),
			minRiskReward: v.number(),
			minLotSize: v.number(),
			minSamples: v.number(),
			supportPercentile: v.number(),
			resistancePercentile: v.number(),
			minTradeNotional: v.number(),
			targetTradeNotional: v.number(),
		}),
		risk: v.object({
			maxOpenRiskFraction: v.number(),
			maxNotional: v.number(),
		}),
		cadence: v.object({
			high: v.number(),
			medium: v.number(),
		}),
		features: v.optional(v.object({
			cooldownEnabled: v.boolean(),
			staleDataEnabled: v.boolean(),
		})),
	}).index("by_ts", ["ts"]),
	chatMessages: defineTable({
		ts: v.number(),
		role: v.union(v.literal("user"), v.literal("assistant"), v.literal("system")),
		content: v.string(),
		sessionId: v.optional(v.string()),
		metadata: v.optional(
			v.object({
				paramChanges: v.optional(v.array(v.string())),
				affectedCoins: v.optional(v.array(v.string())),
			}),
		),
	})
		.index("by_ts", ["ts"])
		.index("by_session", ["sessionId", "ts"]),
	tradingRules: defineTable({
		ruleId: v.string(), // Changed from 'id' to avoid confusion with reserved _id
		type: v.union(v.literal("global"), v.literal("per-pair")),
		coins: v.array(v.string()), // ['ALL'] for global, ['BTC', 'ETH'] for specific pairs
		condition: v.string(), // JSON-serialized condition
		action: v.string(), // JSON-serialized action
		active: v.boolean(),
		priority: v.number(), // Higher priority rules evaluated first
		createdAt: v.number(),
		updatedAt: v.number(),
		createdBy: v.union(v.literal("user"), v.literal("agent"), v.literal("system")),
		description: v.optional(v.string()), // Human-readable rule description
		firedCount: v.optional(v.number()), // Track how often rule has been triggered
		lastFiredAt: v.optional(v.number()),
	})
		.index("by_active_priority", ["active", "priority"])
		.index("by_rule_id", ["ruleId"]),
	// REMOVED: marketIndicators table - indicators computed in-memory by bot runtime
	// bot-core/market-data/state.ts computes indicators on-demand with 30s cache
	// No need to persist to Convex (adds overhead, never queried by UI)
	historicalCandles: defineTable({
		coin: v.string(),
		timeframe: v.union(v.literal("1min"), v.literal("3min"), v.literal("1hour"), v.literal("4hour")),
		timestamp: v.number(),
		open: v.number(),
		high: v.number(),
		low: v.number(),
		close: v.number(),
		volume: v.number(),
	})
		.index("by_coin_timeframe_ts", ["coin", "timeframe", "timestamp"])
		.index("by_ts", ["timestamp"]),
	backtestResults: defineTable({
		backtestId: v.string(),
		startDate: v.number(),
		endDate: v.number(),
		coin: v.string(),
		strategyParams: v.string(), // JSON string
		metrics: v.object({
			totalTrades: v.number(),
			wins: v.number(),
			losses: v.number(),
			winRate: v.number(),
			totalPnl: v.number(),
			sharpeRatio: v.optional(v.number()),
			maxDrawdown: v.number(),
			avgTradePnl: v.number(),
		}),
		trades: v.array(v.object({
			timestamp: v.number(),
			side: v.union(v.literal("buy"), v.literal("sell")),
			price: v.number(),
			size: v.number(),
			pnl: v.number(),
		})),
		createdAt: v.number(),
	})
		.index("by_backtest_id", ["backtestId"])
		.index("by_coin_ts", ["coin", "startDate"]),
});