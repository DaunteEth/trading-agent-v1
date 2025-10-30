import { v } from "convex/values";
import { mutation } from "../_generated/server";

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
				stopPrice: v.optional(v.number()),
				targetPrice: v.optional(v.number()),
			}),
		),
	},
	handler: async (ctx, args) => {
		// Convert to append-only pattern: always insert new documents instead of patching
		// This allows time-series analysis and history tracking
		const document = {
			ts: args.timestamp,
			balance: args.balance,
			realizedPnl: args.realizedPnl,
			openRisk: args.openRisk,
			equity: args.equity,
			markPrices: args.markPrices,
			positions: args.positions,
		};

		// Always insert for append-only pattern
		// getLatest will query the most recent snapshot
		await ctx.db.insert("botState", document);
	},
});
