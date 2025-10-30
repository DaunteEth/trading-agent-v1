import { v } from "convex/values";
import { query } from "../_generated/server";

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

