import { mutation } from "../_generated/server";
import { v } from "convex/values";

/**
 * Store a chat message
 */
export const storeMessage = mutation({
	args: {
		role: v.union(v.literal("user"), v.literal("assistant"), v.literal("system")),
		content: v.string(),
		sessionId: v.optional(v.string()),
		metadata: v.optional(
			v.object({
				paramChanges: v.optional(v.array(v.string())),
				affectedCoins: v.optional(v.array(v.string())),
				toolCalls: v.optional(v.array(v.string())),
			}),
		),
	},
	handler: async (ctx, args) => {
		await ctx.db.insert("chatMessages", {
			ts: Date.now(),
			role: args.role,
			content: args.content,
			sessionId: args.sessionId,
			metadata: args.metadata,
		});
	},
});

