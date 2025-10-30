import { v } from "convex/values";
import { query } from "../_generated/server";

/**
 * Get account value history (equity over time) for dashboard charting
 */
export const getAccountValueHistory = query({
	args: {
		limit: v.optional(v.number()),
		cursor: v.optional(v.string()),
		sinceTs: v.optional(v.number()),
	},
	handler: async (ctx, args) => {
		const limit = Math.min(args.limit ?? 100, 500);
		const sinceTs = args.sinceTs ?? Date.now() - 7 * 24 * 60 * 60 * 1000; // Default 7 days

		let queryBuilder = ctx.db.query("botState").withIndex("by_ts");
		
		if (args.sinceTs) {
			queryBuilder = queryBuilder.filter((q) => q.gte(q.field("ts"), sinceTs));
		}

		const result = await queryBuilder
			.order("desc")
			.paginate({ numItems: limit, cursor: args.cursor ?? null });

		// Return in ascending order for charting (oldest first)
		const sorted = result.page.reverse();

		return {
			data: sorted.map((state) => ({
				timestamp: state.ts,
				equity: state.equity,
				balance: state.balance,
				openRisk: state.openRisk,
				realizedPnl: state.realizedPnl,
			})),
			isDone: result.isDone,
			continueCursor: result.continueCursor,
		};
	},
});

