import { v } from "convex/values";
import { query } from "../_generated/server";

/**
 * Get trade list with filters for dashboard display
 */
export const getTradeList = query({
	args: {
		limit: v.optional(v.number()),
		cursor: v.optional(v.string()),
		coin: v.optional(v.string()),
		sinceTs: v.optional(v.number()),
	},
	handler: async (ctx, args) => {
		// Get current session - only show trades from active session
		const botState = await ctx.db.query("botControl").first();
		const sessionId = botState?.isRunning ? botState.sessionId : null;
		
		if (!sessionId) {
			// No active session - return empty
			return {
				trades: [],
				isDone: true,
				continueCursor: null,
			};
		}
		
		const limit = Math.min(args.limit ?? 50, 200);
		const sinceTs = args.sinceTs ?? Date.now() - 7 * 24 * 60 * 60 * 1000; // Default 7 days

		// Query trades and filter by sessionId
		let allTrades;
		if (args.coin) {
			allTrades = await ctx.db
				.query("trades")
				.withIndex("by_coin_ts", (q) => q.eq("coin", args.coin!))
				.filter((q) => q.gte(q.field("ts"), sinceTs))
				.order("desc")
				.collect();
		} else {
			allTrades = await ctx.db
				.query("trades")
				.withIndex("by_session", (q) => q.eq("sessionId", sessionId))
				.filter((q) => q.gte(q.field("ts"), sinceTs))
				.order("desc")
				.collect();
		}
		
		// Filter by sessionId (for coin queries)
		if (args.coin) {
			allTrades = allTrades.filter(t => t.sessionId === sessionId);
		}
		
		// Manual pagination to avoid cursor issues
		let cursorNum = 0;
		if (args.cursor) {
			const parsed = Number.parseInt(args.cursor, 10);
			if (!Number.isNaN(parsed) && parsed >= 0 && parsed < allTrades.length) {
				cursorNum = parsed;
			}
		}
		
		const endIndex = cursorNum + limit;
		const page = allTrades.slice(cursorNum, endIndex);
		const isDone = endIndex >= allTrades.length;

		return {
			trades: page.map((trade) => ({
				_id: trade._id,
				ts: trade.ts,
				coin: trade.coin,
				side: trade.side,
				size: trade.size,
				fillPrice: trade.fillPrice,
				realizedPnl: trade.realizedPnl ?? 0,
				rationale: trade.rationale,
				cadence: trade.cadence,
				balanceAfter: trade.balanceAfter,
				equityAfter: trade.equityAfter,
				openRiskAfter: trade.openRiskAfter,
			})),
			isDone,
			continueCursor: isDone ? null : String(endIndex),
		};
	},
});

