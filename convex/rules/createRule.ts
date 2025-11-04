import { mutation } from "../_generated/server";
import { v } from "convex/values";

/**
 * Create a new trading rule
 */
export const createRule = mutation({
	args: {
		ruleId: v.string(),
		type: v.union(v.literal("global"), v.literal("per-pair")),
		coins: v.array(v.string()),
		condition: v.string(), // JSON-serialized
		action: v.string(), // JSON-serialized
		priority: v.number(),
		createdBy: v.union(v.literal("user"), v.literal("agent"), v.literal("system")),
		description: v.optional(v.string()),
	},
	handler: async (ctx, args) => {
		// Check if rule with this ID already exists
		const existing = await ctx.db
			.query("tradingRules")
			.withIndex("by_rule_id", (q) => q.eq("ruleId", args.ruleId))
			.first();

		if (existing) {
			throw new Error(`Rule with ID ${args.ruleId} already exists`);
		}

		const now = Date.now();
		const docId = await ctx.db.insert("tradingRules", {
			ruleId: args.ruleId,
			type: args.type,
			coins: args.coins,
			condition: args.condition,
			action: args.action,
			active: true,
			priority: args.priority,
			createdAt: now,
			updatedAt: now,
			createdBy: args.createdBy,
			description: args.description,
			firedCount: 0,
		});

		return { success: true, ruleId: args.ruleId, docId };
	},
});

/**
 * List all active trading rules
 */
export const listRules = mutation({
	args: {
		coin: v.optional(v.string()),
		activeOnly: v.optional(v.boolean()),
	},
	handler: async (ctx, args) => {
		let query = ctx.db.query("tradingRules");

		// Apply filters
		if (args.activeOnly) {
			query = query.filter((q) => q.eq(q.field("active"), true));
		}

		const rules = await query.collect();

		// Filter by coin if specified
		if (args.coin) {
			return rules.filter(
				(r) => r.type === "global" || r.coins.includes(args.coin!) || r.coins.includes("ALL")
			);
		}

		return rules;
	},
});

/**
 * Toggle a rule's active status
 */
export const toggleRule = mutation({
	args: {
		ruleId: v.string(),
	},
	handler: async (ctx, args) => {
		const rule = await ctx.db
			.query("tradingRules")
			.withIndex("by_rule_id", (q) => q.eq("ruleId", args.ruleId))
			.first();

		if (!rule) {
			throw new Error(`Rule ${args.ruleId} not found`);
		}

		await ctx.db.patch(rule._id, {
			active: !rule.active,
			updatedAt: Date.now(),
		});

		return { success: true, newStatus: !rule.active };
	},
});

/**
 * Delete a trading rule
 */
export const deleteRule = mutation({
	args: {
		ruleId: v.string(),
	},
	handler: async (ctx, args) => {
		const rule = await ctx.db
			.query("tradingRules")
			.withIndex("by_rule_id", (q) => q.eq("ruleId", args.ruleId))
			.first();

		if (!rule) {
			throw new Error(`Rule ${args.ruleId} not found`);
		}

		await ctx.db.delete(rule._id);

		return { success: true };
	},
});

/**
 * Update rule fired statistics
 */
export const recordRuleFired = mutation({
	args: {
		ruleId: v.string(),
	},
	handler: async (ctx, args) => {
		const rule = await ctx.db
			.query("tradingRules")
			.withIndex("by_rule_id", (q) => q.eq("ruleId", args.ruleId))
			.first();

		if (!rule) {
			return { success: false, message: "Rule not found" };
		}

		await ctx.db.patch(rule._id, {
			firedCount: (rule.firedCount ?? 0) + 1,
			lastFiredAt: Date.now(),
		});

		return { success: true };
	},
});

