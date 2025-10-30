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
			const limit = Math.min(args.limit ?? 50, 200); // Cap at 200 per Convex conventions
			const coin = args.coin;
			
			const queryBuilder = coin
				? ctx.db
						.query("trades")
						.withIndex("by_coin_ts", (q) => q.eq("coin", coin))
				: ctx.db.query("trades").withIndex("by_ts");

			const result = await queryBuilder
				.order("desc")
				.paginate({ numItems: limit, cursor: args.cursor ?? null });

			return {
				trades: result.page.map((trade) => ({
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
				isDone: result.isDone,
				continueCursor: result.continueCursor,
			};
		} catch (error) {
			const message =
				error instanceof Error ? error.message : JSON.stringify(error);
			throw new Error(`getRecentTrades failure: ${message}`);
		}
	},
});
