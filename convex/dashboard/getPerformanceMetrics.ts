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
		// Get current session - only analyze trades from active session
		const botState = await ctx.db.query("botControl").first();
		const sessionId = botState?.isRunning ? botState.sessionId : null;
		
		if (!sessionId) {
			// No active session - return empty metrics
			return {
				totalTrades: 0,
				wins: 0,
				losses: 0,
				winRate: 0,
				totalRealizedPnl: 0,
				currentEquity: 0,
				currentBalance: 0,
				currentOpenRisk: 0,
			};
		}
		
		const sinceTs = args.sinceTs ?? Date.now() - 7 * 24 * 60 * 60 * 1000; // Default 7 days

		// Fetch all trades since the timestamp filtered by sessionId
		const allTrades = await ctx.db
			.query("trades")
			.withIndex("by_session", (q) => q.eq("sessionId", sessionId))
			.filter((q) => q.gte(q.field("ts"), sinceTs))
			.collect();

		const trades = allTrades.map((t) => ({
			realizedPnl: t.realizedPnl ?? 0,
			side: t.side,
		}));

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

