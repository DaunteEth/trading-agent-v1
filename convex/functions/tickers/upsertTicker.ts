import { mutation } from "../../_generated/server";
import { v } from "convex/values";

const subscriptionsSchema = v.object({
	trades: v.boolean(),
	bbo: v.boolean(),
	l2Book: v.optional(v.boolean()),
	candles: v.optional(v.boolean()),
});

export const upsertTicker = mutation({
	args: {
		ticker: v.object({
			symbol: v.string(),
			hyperliquidSymbol: v.string(),
			displayName: v.string(),
			defaultActive: v.optional(v.boolean()),
			allowTrading: v.boolean(),
			subscriptions: subscriptionsSchema,
			aliases: v.optional(v.array(v.string())),
			tags: v.optional(v.array(v.string())),
			metadata: v.optional(v.string()),
		}),
		overrideActive: v.optional(v.boolean()),
	},
	handler: async (ctx, args) => {
		const { ticker, overrideActive } = args;
		const now = Date.now();
		const existing = await ctx.db
			.query("tickers")
			.withIndex("by_symbol", (q) => q.eq("symbol", ticker.symbol))
			.unique();

		if (!existing) {
			await ctx.db.insert("tickers", {
				symbol: ticker.symbol,
				hyperliquidSymbol: ticker.hyperliquidSymbol,
				displayName: ticker.displayName,
				active: ticker.defaultActive ?? true,
				allowTrading: ticker.allowTrading,
				listed: false,
				resolvedSymbol: ticker.hyperliquidSymbol,
				subscriptions: ticker.subscriptions,
				aliases: ticker.aliases ?? undefined,
				tags: ticker.tags ?? undefined,
				metadata: ticker.metadata,
				createdAt: now,
				updatedAt: now,
			});
			return { status: "created" as const };
		}

		const shouldUpdateActive =
			overrideActive === true && typeof ticker.defaultActive === "boolean";

		const patch: Record<string, unknown> = {
			hyperliquidSymbol: ticker.hyperliquidSymbol,
			displayName: ticker.displayName,
			allowTrading: ticker.allowTrading,
			subscriptions: ticker.subscriptions,
			aliases: ticker.aliases ?? undefined,
			tags: ticker.tags ?? undefined,
			metadata: ticker.metadata,
			updatedAt: now,
		};

		if (shouldUpdateActive) {
			patch.active = ticker.defaultActive;
		}

		if (existing.resolvedSymbol === existing.hyperliquidSymbol) {
			patch.resolvedSymbol = ticker.hyperliquidSymbol;
		}

		await ctx.db.patch(existing._id, patch);

		return { status: "updated" as const };
	},
});
