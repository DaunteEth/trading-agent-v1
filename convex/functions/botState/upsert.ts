import { v } from "convex/values";
import { mutation } from "../../_generated/server";

export const upsertState = mutation({
	args: {
		timestamp: v.number(),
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
	},
	handler: async (ctx, args) => {
		const existing = await ctx.db.query("botState").order("desc").first();

		const document = {
			ts: args.timestamp,
			balance: args.balance,
			realizedPnl: args.realizedPnl,
			openRisk: args.openRisk,
			equity: args.equity,
			markPrices: args.markPrices,
			positions: args.positions,
		};

		if (existing) {
			await ctx.db.patch(existing._id, document);
		} else {
			await ctx.db.insert("botState", document);
		}
	},
});
