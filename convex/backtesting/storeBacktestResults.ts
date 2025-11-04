import { v } from "convex/values";
import { mutation } from "../_generated/server";

/**
 * Store backtest results from Python backtesting engine
 */
export const storeBacktestResults = mutation({
	args: {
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
		trades: v.array(
			v.object({
				timestamp: v.number(),
				side: v.union(v.literal("buy"), v.literal("sell")),
				price: v.number(),
				size: v.number(),
				pnl: v.number(),
			}),
		),
	},
	handler: async (ctx, args) => {
		// Check if backtest already exists
		const existing = await ctx.db
			.query("backtestResults")
			.withIndex("by_backtest_id", (q) => q.eq("backtestId", args.backtestId))
			.first();

		if (existing) {
			throw new Error(`Backtest ${args.backtestId} already exists`);
		}

		// Insert new backtest result
		await ctx.db.insert("backtestResults", {
			backtestId: args.backtestId,
			startDate: args.startDate,
			endDate: args.endDate,
			coin: args.coin,
			strategyParams: args.strategyParams,
			metrics: args.metrics,
			trades: args.trades,
			createdAt: Date.now(),
		});

		return { success: true, backtestId: args.backtestId };
	},
});

