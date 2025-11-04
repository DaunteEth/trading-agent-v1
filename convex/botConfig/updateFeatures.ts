import { v } from "convex/values";
import { mutation } from "../_generated/server";

/**
 * Update feature toggles (cooldown, stale data)
 */
export const updateFeatures = mutation({
	args: {
		cooldownEnabled: v.optional(v.boolean()),
		staleDataEnabled: v.optional(v.boolean()),
	},
	handler: async (ctx, args) => {
		// Get latest config
		const existing = await ctx.db.query("botConfig").order("desc").first();
		
		if (!existing) {
			throw new Error("No bot config found. Bot must be started at least once.");
		}
		
		// Update features
		// Default: cooldown DISABLED, stale data check ENABLED
		const features = {
			cooldownEnabled: args.cooldownEnabled ?? existing.features?.cooldownEnabled ?? false,
			staleDataEnabled: args.staleDataEnabled ?? existing.features?.staleDataEnabled ?? true,
		};
		
		// Update the config
		await ctx.db.patch(existing._id, {
			features,
			ts: Date.now(),
		});
		
		return { success: true, features };
	},
});

