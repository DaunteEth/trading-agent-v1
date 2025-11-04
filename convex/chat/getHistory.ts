import { query } from "../_generated/server";
import { v } from "convex/values";

/**
 * Get chat message history for a session
 */
export const getHistory = query({
	args: {
		sessionId: v.optional(v.string()),
		limit: v.optional(v.number()),
	},
	handler: async (ctx, args) => {
		const limit = args.limit ?? 50;

		if (args.sessionId) {
			const messages = await ctx.db
				.query("chatMessages")
				.withIndex("by_session", (q) => q.eq("sessionId", args.sessionId!))
				.order("desc")
				.take(limit);
			return messages.reverse(); // Return chronological order
		} else {
			const messages = await ctx.db
				.query("chatMessages")
				.withIndex("by_ts")
				.order("desc")
				.take(limit);
			return messages.reverse(); // Return chronological order
		}
	},
});

