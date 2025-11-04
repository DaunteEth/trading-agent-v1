import { query } from "../_generated/server";
import { v } from "convex/values";

/**
 * Get all trading rules
 */
export const getAllRules = query({
	args: {
		activeOnly: v.optional(v.boolean()),
	},
	handler: async (ctx, args) => {
		if (args.activeOnly) {
			return await ctx.db
				.query("tradingRules")
				.withIndex("by_active_priority", (q) => 
					q.eq("active", true)
				)
				.collect();
		}

		return await ctx.db.query("tradingRules").collect();
	},
});

/**
 * Get rules for a specific coin
 */
export const getRulesForCoin = query({
	args: {
		coin: v.string(),
		activeOnly: v.optional(v.boolean()),
	},
	handler: async (ctx, args) => {
		const allRules = await ctx.db.query("tradingRules").collect();

		const applicableRules = allRules.filter((rule) => {
			// Apply active filter if requested
			if (args.activeOnly && !rule.active) {
				return false;
			}

			// Check if rule applies to this coin
			return (
				rule.type === "global" ||
				rule.coins.includes(args.coin) ||
				rule.coins.includes("ALL")
			);
		});

		// Sort by priority
		return applicableRules.sort((a, b) => b.priority - a.priority);
	},
});

/**
 * Get a specific rule by ID
 */
export const getRule = query({
	args: {
		ruleId: v.string(),
	},
	handler: async (ctx, args) => {
		const rule = await ctx.db
			.query("tradingRules")
			.withIndex("by_rule_id", (q) => q.eq("ruleId", args.ruleId))
			.first();

		return rule;
	},
});

