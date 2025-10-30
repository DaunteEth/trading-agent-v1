import { v } from "convex/values";
import { query } from "../_generated/server";

/**
 * Get bot state history for time-series analysis.
 * Returns snapshots ordered by timestamp (most recent first).
 */
export const getStateHistory = query({
	args: {
		limit: v.optional(v.number()),
		since: v.optional(v.number()),
		cursor: v.optional(v.string()),
	},
	returns: v.object({
		states: v.array(
			v.object({
				_id: v.id("botState"),
				ts: v.number(),
				balance: v.number(),
				realizedPnl: v.number(),
				openRisk: v.number(),
				equity: v.number(),
				markPrices: v.record(v.string(), v.number()),
				positions: v.record(
					v.string(),
					v.object({
						size: v.number(),
						avgEntryPrice: v.number(),
						lots: v.array(
							v.object({
								size: v.number(),
								price: v.number(),
								openedAt: v.number(),
							}),
						),
					}),
				),
			}),
		),
		isDone: v.boolean(),
		continueCursor: v.optional(v.string()),
	}),
	handler: async (ctx, args) => {
		const limit = Math.min(args.limit ?? 100, 500); // Cap at 500 per Convex conventions
		const since = args.since;

		let queryBuilder = ctx.db.query("botState").withIndex("by_ts");
		
		if (since) {
			queryBuilder = queryBuilder.filter((q) => q.gte(q.field("ts"), since));
		}

		const result = await queryBuilder
			.order("desc")
			.paginate({ numItems: limit, cursor: args.cursor ?? null });

		return {
			states: result.page.map((state) => ({
				_id: state._id,
				ts: state.ts,
				balance: state.balance,
				realizedPnl: state.realizedPnl,
				openRisk: state.openRisk,
				equity: state.equity,
				markPrices: state.markPrices,
				positions: state.positions,
			})),
			isDone: result.isDone,
			continueCursor: result.continueCursor,
		};
	},
});

