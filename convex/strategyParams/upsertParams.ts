import { v } from "convex/values";
import { mutation, query } from "../_generated/server";

export const upsertParams = mutation({
	args: {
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
	},
	returns: v.id("strategyParams"),
	handler: async (ctx, args) => {
		// Check if recent params exist for this coin
		const recent = await ctx.db
			.query("strategyParams")
			.withIndex("by_coin_ts", (q) => q.eq("coin", args.coin))
			.order("desc")
			.first();

		// Only insert if more than 1 hour has passed or params are significantly different
		const shouldInsert =
			!recent ||
			Date.now() - recent.timestamp > 60 * 60 * 1000 ||
			Math.abs(
				(recent.performance.winRate - args.performance.winRate) /
					Math.max(recent.performance.winRate, 0.01),
			) > 0.2;

		if (shouldInsert) {
			return await ctx.db.insert("strategyParams", {
				coin: args.coin,
				timestamp: args.timestamp,
				params: args.params,
				performance: args.performance,
				regime: args.regime,
			});
		}

		// Update existing if within time window
		if (recent) {
			await ctx.db.patch(recent._id, {
				timestamp: args.timestamp,
				params: args.params,
				performance: args.performance,
				regime: args.regime,
			});
			return recent._id;
		}

		// Fallback insert
		return await ctx.db.insert("strategyParams", {
			coin: args.coin,
			timestamp: args.timestamp,
			params: args.params,
			performance: args.performance,
			regime: args.regime,
		});
	},
});

export const getLatestParams = query({
	args: {
		coin: v.string(),
	},
	returns: v.union(
		v.null(),
		v.object({
			_id: v.id("strategyParams"),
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
		}),
	),
	handler: async (ctx, args) => {
		const latest = await ctx.db
			.query("strategyParams")
			.withIndex("by_coin_ts", (q) => q.eq("coin", args.coin))
			.order("desc")
			.first();

		return latest ?? null;
	},
});

