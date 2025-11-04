import { v } from "convex/values";
import { mutation } from "../_generated/server";

export const logTrade = mutation({
	args: {
		trade: v.object({
			ts: v.number(),
			coin: v.string(),
			side: v.union(v.literal("buy"), v.literal("sell")),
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
			stopPrice: v.optional(v.number()),
			targetPrice: v.optional(v.number()),
			entryPrice: v.optional(v.number()),
			sessionId: v.optional(v.string()),
		}),
	},
	returns: v.null(),
	handler: async (ctx, args) => {
		// Auto-attach sessionId if not provided and bot is running
		let sessionId = args.trade.sessionId;
		if (!sessionId) {
			const botState = await ctx.db.query("botControl").first();
			if (botState?.isRunning) {
				sessionId = botState.sessionId;
			}
		}
		
		await ctx.db.insert("trades", {
			...args.trade,
			sessionId,
		});
		return null;
	},
});
