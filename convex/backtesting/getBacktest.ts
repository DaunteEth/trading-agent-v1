import { v } from "convex/values";
import { query } from "../_generated/server";

/**
 * Get a specific backtest result by ID
 */
export const getBacktest = query({
	args: {
		backtestId: v.string(),
	},
	returns: v.union(
		v.null(),
		v.object({
			backtestId: v.string(),
			startDate: v.number(),
			endDate: v.number(),
			coin: v.string(),
			strategyParams: v.string(),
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
			trades: v.array(
				v.object({
					timestamp: v.number(),
					side: v.union(v.literal("buy"), v.literal("sell")),
					price: v.number(),
					size: v.number(),
					pnl: v.number(),
				}),
			),
			createdAt: v.number(),
		}),
	),
	handler: async (ctx, args) => {
		const backtest = await ctx.db
			.query("backtestResults")
			.withIndex("by_backtest_id", (q) => q.eq("backtestId", args.backtestId))
			.first();

		return backtest ?? null;
	},
});

