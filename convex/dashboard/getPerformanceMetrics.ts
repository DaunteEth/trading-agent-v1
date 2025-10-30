import { v } from "convex/values";
import { query } from "../_generated/server";

/**
 * Get aggregated performance metrics for dashboard
 */
export const getPerformanceMetrics = query({
	args: {
		sinceTs: v.optional(v.number()),
	},
	handler: async (ctx, args) => {
		const sinceTs = args.sinceTs ?? Date.now() - 7 * 24 * 60 * 60 * 1000; // Default 7 days

		// Fetch all trades since the timestamp
		const trades: Array<{
			realizedPnl: number;
			side: "buy" | "sell";
		}> = [];
		let cursor: string | null = null;
		let isDone = false;

		while (!isDone) {
			const result = await ctx.db
				.query("trades")
				.withIndex("by_ts", (q) => q.gte("ts", sinceTs))
				.order("desc")
				.paginate({ numItems: 200, cursor: cursor ?? null });

			trades.push(...result.page.map((t) => ({
				realizedPnl: t.realizedPnl ?? 0,
				side: t.side,
			})));

			cursor = result.continueCursor ?? null;
			isDone = result.isDone;
		}

		// Calculate metrics
		const totalTrades = trades.length;
		const wins = trades.filter((t) => t.realizedPnl > 0).length;
		const losses = trades.filter((t) => t.realizedPnl < 0).length;
		const totalPnl = trades.reduce((sum, t) => sum + t.realizedPnl, 0);
		const winRate = totalTrades > 0 ? wins / totalTrades : 0;

		// Get latest bot state for current equity
		const latestState = await ctx.db
			.query("botState")
			.withIndex("by_ts")
			.order("desc")
			.first();

		return {
			totalTrades,
			wins,
			losses,
			winRate,
			totalRealizedPnl: totalPnl,
			currentEquity: latestState?.equity ?? 0,
			currentBalance: latestState?.balance ?? 0,
			currentOpenRisk: latestState?.openRisk ?? 0,
		};
	},
});

