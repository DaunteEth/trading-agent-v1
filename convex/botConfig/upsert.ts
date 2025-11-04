import { v } from "convex/values";
import { mutation } from "../_generated/server";

/**
 * Upsert bot configuration (called by bot-core on startup)
 */
export const upsertConfig = mutation({
	args: {
		paperStartingBalance: v.number(),
		strategy: v.object({
			volatilityFloor: v.number(),
			minRiskReward: v.number(),
			minLotSize: v.number(),
			minSamples: v.number(),
			supportPercentile: v.number(),
			resistancePercentile: v.number(),
			minTradeNotional: v.number(),
			targetTradeNotional: v.number(),
		}),
		risk: v.object({
			maxOpenRiskFraction: v.number(),
			maxNotional: v.number(),
		}),
		cadence: v.object({
			high: v.number(),
			medium: v.number(),
		}),
		features: v.optional(v.object({
			cooldownEnabled: v.boolean(),
			staleDataEnabled: v.boolean(),
		})),
	},
	handler: async (ctx, args) => {
		// Get existing config to preserve feature toggles if not provided
		const existing = await ctx.db.query("botConfig").order("desc").first();
		
		// Delete old config entries (keep only latest)
		const allExisting = await ctx.db.query("botConfig").collect();
		for (const doc of allExisting) {
			await ctx.db.delete(doc._id);
		}
		
		// Preserve feature toggles from existing config if not provided
		// Default: cooldown DISABLED (user can enable via UI), stale data check ENABLED
		const features = args.features ?? {
			cooldownEnabled: existing?.features?.cooldownEnabled ?? false,
			staleDataEnabled: existing?.features?.staleDataEnabled ?? true,
		};
		
		// Insert new config
		await ctx.db.insert("botConfig", {
			ts: Date.now(),
			paperStartingBalance: args.paperStartingBalance,
			strategy: args.strategy,
			risk: args.risk,
			cadence: args.cadence,
			features,
		});
	},
});

