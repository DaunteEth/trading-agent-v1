import { query } from "../_generated/server";
import { v } from "convex/values";

export const listTickers = query({
	args: {},
	returns: v.array(
		v.object({
			_id: v.id("tickers"),
			symbol: v.string(),
			hyperliquidSymbol: v.string(),
			displayName: v.string(),
			active: v.boolean(),
			allowTrading: v.boolean(),
			listed: v.boolean(),
			resolvedSymbol: v.string(),
			subscriptions: v.object({
				trades: v.boolean(),
				bbo: v.boolean(),
				l2Book: v.optional(v.boolean()),
				candles: v.optional(v.boolean()),
			}),
			aliases: v.optional(v.array(v.string())),
			tags: v.optional(v.array(v.string())),
			metadata: v.optional(v.string()),
			createdAt: v.number(),
			updatedAt: v.number(),
		}),
	),
	handler: async (ctx) => {
		const rows = await ctx.db
			.query("tickers")
			.withIndex("by_symbol")
			.take(1000); // Reasonable limit for tickers

		return rows
			.sort((a, b) => a.symbol.localeCompare(b.symbol))
			.map((row) => ({
				_id: row._id,
				symbol: row.symbol,
				hyperliquidSymbol: row.hyperliquidSymbol,
				displayName: row.displayName,
				active: row.active,
				allowTrading: row.allowTrading,
				listed: row.listed,
				resolvedSymbol: row.resolvedSymbol,
				subscriptions: row.subscriptions,
				aliases: row.aliases,
				tags: row.tags,
				metadata: row.metadata,
				createdAt: row.createdAt,
				updatedAt: row.updatedAt,
			}));
	},
});
