import { v } from "convex/values";
import { query } from "../_generated/server";

/**
 * List all backtest results, optionally filtered by coin
 */
export const listBacktests = query({
	args: {
		coin: v.optional(v.string()),
		limit: v.optional(v.number()),
	},
	returns: v.array(
		v.object({
			backtestId: v.string(),
			startDate: v.number(),
			endDate: v.number(),
			coin: v.string(),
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
			createdAt: v.number(),
		}),
	),
	handler: async (ctx, args) => {
		const limit = Math.min(args.limit ?? 100, 500);

		let results;
		if (args.coin) {
			results = await ctx.db
				.query("backtestResults")
				.withIndex("by_coin_ts", (q) => q.eq("coin", args.coin!))
				.order("desc")
				.take(limit);
		} else {
			results = await ctx.db
				.query("backtestResults")
				.order("desc")
				.take(limit);
		}

		return results.map((r) => ({
			backtestId: r.backtestId,
			startDate: r.startDate,
			endDate: r.endDate,
			coin: r.coin,
			metrics: r.metrics,
			createdAt: r.createdAt,
		}));
	},
});

