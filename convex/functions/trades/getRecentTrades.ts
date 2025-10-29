import { v } from "convex/values";
import { query } from "../../_generated/server";

export const getRecentTrades = query({
	args: {
		coin: v.optional(v.string()),
		limit: v.optional(v.number()),
	},
	returns: v.array(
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
	handler: async (ctx, args) => {
		try {
			const limit = args.limit ?? 50;
			const coin = args.coin;
			const queryBuilder = coin
				? ctx.db
						.query("trades")
						.withIndex("by_coin_ts", (q) => q.eq("coin", coin))
				: ctx.db.query("trades").withIndex("by_ts");

			const trades = await queryBuilder.order("desc").take(limit);

			return trades.map((trade) => ({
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
			}));
		} catch (error) {
			const message =
				error instanceof Error ? error.message : JSON.stringify(error);
			throw new Error(`getRecentTrades failure: ${message}`);
		}
	},
});
