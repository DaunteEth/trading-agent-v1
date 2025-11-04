import { mutation, query } from "../_generated/server";
import { v } from "convex/values";

/**
 * Upsert bot control state (mutation)
 */
export const upsertState = mutation({
	args: {
		isRunning: v.boolean(),
		startedAt: v.number(),
		stoppedAt: v.optional(v.number()),
		sessionId: v.string(),
		pid: v.optional(v.number()),
		lastHeartbeat: v.optional(v.number()),
	},
	handler: async (ctx, args) => {
		// Delete old state
		const existing = await ctx.db.query("botControl").collect();
		for (const doc of existing) {
			await ctx.db.delete(doc._id);
		}
		
		// Insert new state - only include optional fields if provided
		const stateToInsert: {
			isRunning: boolean;
			startedAt: number;
			sessionId: string;
			stoppedAt?: number;
			pid?: number;
			lastHeartbeat?: number;
		} = {
			isRunning: args.isRunning,
			startedAt: args.startedAt,
			sessionId: args.sessionId,
		};
		
		if (args.stoppedAt !== undefined) {
			stateToInsert.stoppedAt = args.stoppedAt;
		}
		if (args.pid !== undefined) {
			stateToInsert.pid = args.pid;
		}
		if (args.lastHeartbeat !== undefined) {
			stateToInsert.lastHeartbeat = args.lastHeartbeat;
		}
		
		await ctx.db.insert("botControl", stateToInsert);
	},
});

/**
 * Get current bot control state (query)
 */
export const getBotControlState = query({
	args: {},
	handler: async (ctx) => {
		const state = await ctx.db.query("botControl").first();
		return state ?? null;
	},
});

