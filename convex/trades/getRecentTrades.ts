import { v } from "convex/values";
import { query } from "../_generated/server";

export const getRecentTrades = query({
	args: {
		coin: v.optional(v.string()),
		limit: v.optional(v.number()),
		cursor: v.optional(v.string()),
	},
	returns: v.object({
		trades: v.array(
			v.object({
				_id: v.id("trades"),
				ts: v.number(),
				coin: v.string(),
				side: v.string(),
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
			}),
		),
		isDone: v.boolean(),
		continueCursor: v.optional(v.string()),
	}),
	handler: async (ctx, args) => {
		try {
			// Get current session - only show trades from active session
			const botState = await ctx.db.query("botControl").first();
			const sessionId = botState?.isRunning ? botState.sessionId : null;
			
			if (!sessionId) {
				// No active session - return empty
				return {
					trades: [],
					isDone: true,
					continueCursor: undefined,
				};
			}
			
			const limit = Math.min(args.limit ?? 50, 200); // Cap at 200 per Convex conventions
			const coin = args.coin;
			
			// Filter by sessionId first, then by coin if specified
			let allTrades;
			if (coin) {
				allTrades = await ctx.db
					.query("trades")
					.withIndex("by_coin_ts", (q) => q.eq("coin", coin))
					.order("desc")
					.collect();
			} else {
				allTrades = await ctx.db
					.query("trades")
					.withIndex("by_session", (q) => q.eq("sessionId", sessionId))
					.order("desc")
					.collect();
			}
			
			// Filter by sessionId
			const filteredTrades = allTrades.filter(t => t.sessionId === sessionId);
			
			// Paginate manually
			const cursor = args.cursor ? Number.parseInt(args.cursor, 10) : 0;
			const page = filteredTrades.slice(cursor, cursor + limit);
			const isDone = cursor + limit >= filteredTrades.length;

			return {
				trades: page.map((trade) => ({
					_id: trade._id,
					ts: trade.ts,
					coin: trade.coin,
					side: trade.side,
					size: trade.size,
					fillPrice: trade.fillPrice,
					latencyMs: trade.latencyMs,
					rationale: trade.rationale,
					filters: trade.filters,
					realizedPnl: trade.realizedPnl,
					positionSizeAfter: trade.positionSizeAfter,
					lotsAfter: trade.lotsAfter,
					cadence: trade.cadence,
					balanceAfter: trade.balanceAfter,
					equityAfter: trade.equityAfter,
					openRiskAfter: trade.openRiskAfter,
				})),
				isDone,
				continueCursor: isDone ? undefined : String(cursor + limit),
			};
		} catch (error) {
			const message =
				error instanceof Error ? error.message : JSON.stringify(error);
			throw new Error(`getRecentTrades failure: ${message}`);
		}
	},
});
