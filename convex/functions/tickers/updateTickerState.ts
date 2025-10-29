import { mutation } from "../../_generated/server";
import { v } from "convex/values";

export const updateTickerState = mutation({
	args: {
		symbol: v.string(),
		patch: v.object({
			active: v.optional(v.boolean()),
			listed: v.optional(v.boolean()),
			resolvedSymbol: v.optional(v.string()),
			allowTrading: v.optional(v.boolean()),
			metadata: v.optional(v.string()),
		}),
	},
	handler: async (ctx, args) => {
		const { symbol, patch } = args;
		const existing = await ctx.db
			.query("tickers")
			.withIndex("by_symbol", (q) => q.eq("symbol", symbol))
			.unique();

		if (!existing) {
			throw new Error(`Ticker ${symbol} not found`);
		}

		const updates: Record<string, unknown> = {};
		if (patch.active !== undefined) {
			updates.active = patch.active;
		}
		if (patch.listed !== undefined) {
			updates.listed = patch.listed;
		}
		if (patch.resolvedSymbol !== undefined) {
			updates.resolvedSymbol = patch.resolvedSymbol;
		}
		if (patch.allowTrading !== undefined) {
			updates.allowTrading = patch.allowTrading;
		}
		if (patch.metadata !== undefined) {
			updates.metadata = patch.metadata;
		}

		if (Object.keys(updates).length === 0) {
			return { status: "noop" as const };
		}

		updates.updatedAt = Date.now();
		await ctx.db.patch(existing._id, updates);
		return { status: "updated" as const };
	},
});
