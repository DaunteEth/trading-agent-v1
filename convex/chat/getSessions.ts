import { query } from "../_generated/server";
import { v } from "convex/values";

/**
 * Get chat session history with previews
 */
export const getSessions = query({
	args: {
		limit: v.optional(v.number()),
	},
	handler: async (ctx, args) => {
		const limit = args.limit ?? 10;

		// Get all messages, group by sessionId
		const messages = await ctx.db
			.query("chatMessages")
			.withIndex("by_ts")
			.order("desc")
			.take(200);

		const sessionMap = new Map<
			string,
			{ lastTs: number; preview: string; messageCount: number }
		>();

		for (const msg of messages) {
			if (!msg.sessionId) continue;

			if (!sessionMap.has(msg.sessionId)) {
				sessionMap.set(msg.sessionId, {
					lastTs: msg.ts,
					preview:
						msg.role === "user"
							? msg.content.substring(0, 40)
							: `AI: ${msg.content.substring(0, 35)}`,
					messageCount: 1,
				});
			} else {
				const session = sessionMap.get(msg.sessionId)!;
				session.messageCount++;
			}
		}

		return Array.from(sessionMap.entries())
			.map(([sessionId, data]) => ({
				sessionId,
				lastTs: data.lastTs,
				preview: data.preview,
				messageCount: data.messageCount,
			}))
			.sort((a, b) => b.lastTs - a.lastTs)
			.slice(0, limit);
	},
});

