import { query } from "../_generated/server";

/**
 * Get live prices from the most recent botState
 * This is a lightweight query for UI display
 */
export const getLivePrices = query({
	handler: async (ctx) => {
		const latestState = await ctx.db
			.query("botState")
			.withIndex("by_ts")
			.order("desc")
			.first();

		if (!latestState) {
			return { prices: {}, timestamp: Date.now() };
		}

		return {
			prices: latestState.markPrices ?? {},
			timestamp: latestState.ts,
		};
	},
});
