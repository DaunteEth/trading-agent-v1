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
	})
		.index("by_coin_ts", ["coin", "ts"])
		.index("by_ts", ["ts"]),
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
	}).index("by_timestamp", ["timestamp"]),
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
	})
		.index("by_coin_cadence_ts", ["coin", "cadence", "timestamp"])
		.index("by_ts", ["timestamp"]),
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
});
