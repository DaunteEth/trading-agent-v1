import { v } from "convex/values";
import { mutation } from "../_generated/server";

export const logAgentRun = mutation({
	args: {
		timestamp: v.number(),
		runId: v.string(),
		coin: v.string(),
		snapshot: v.string(),
		rationale: v.string(),
		toolCalls: v.array(
			v.object({
				name: v.string(),
				latencyMs: v.optional(v.number()),
				payload: v.optional(v.string()),
			}),
		),
		sessionId: v.optional(v.string()),
	},
	returns: v.null(),
	handler: async (ctx, args) => {
		// Auto-attach sessionId if not provided and bot is running
		let sessionId = args.sessionId;
		if (!sessionId) {
			const botState = await ctx.db.query("botControl").first();
			if (botState?.isRunning) {
				sessionId = botState.sessionId;
			}
		}
		
		await ctx.db.insert("agentRuns", {
			...args,
			sessionId,
		});
		return null;
	},
});
