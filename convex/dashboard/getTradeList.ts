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
		const limit = Math.min(args.limit ?? 50, 200);
		const sinceTs = args.sinceTs ?? Date.now() - 7 * 24 * 60 * 60 * 1000; // Default 7 days

		let queryBuilder = args.coin
			? ctx.db
					.query("trades")
					.withIndex("by_coin_ts", (q) => q.eq("coin", args.coin!))
			: ctx.db.query("trades").withIndex("by_ts");

		if (args.sinceTs) {
			queryBuilder = queryBuilder.filter((q) => q.gte(q.field("ts"), sinceTs));
		}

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
				realizedPnl: trade.realizedPnl ?? 0,
				rationale: trade.rationale,
				cadence: trade.cadence,
				balanceAfter: trade.balanceAfter,
				equityAfter: trade.equityAfter,
				openRiskAfter: trade.openRiskAfter,
			})),
			isDone: result.isDone,
			continueCursor: result.continueCursor,
		};
	},
});

