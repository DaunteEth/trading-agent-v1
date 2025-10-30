import { v } from "convex/values";
import { query } from "../_generated/server";

/**
 * Get live prices for all active pairs from latest bot state
 */
export const getLivePrices = query({
	args: {},
	returns: v.record(
		v.string(),
		v.object({
			lastPrice: v.number(),
			timestamp: v.number(),
		}),
	),
	handler: async (ctx) => {
		// Get latest bot state which has markPrices
		const latest = await ctx.db.query("botState").order("desc").first();
		if (!latest) return {};

		return Object.fromEntries(
			Object.entries(latest.markPrices).map(([coin, price]) => [
				coin,
				{ lastPrice: price, timestamp: latest.ts },
			]),
		);
	},
});

