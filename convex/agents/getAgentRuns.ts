import { query } from "../_generated/server";
import { paginationOptsValidator } from "convex/server";

export const getAgentRuns = query({
	args: {
		paginationOpts: paginationOptsValidator,
	},
	handler: async (ctx, args) => {
		// Get current session - only show runs from active session
		const botState = await ctx.db.query("botControl").first();
		const sessionId = botState?.isRunning ? botState.sessionId : null;
		
		if (!sessionId) {
			// No active session - return empty using Convex's paginate format
			// Use a dummy query that returns nothing - reset cursor to avoid invalid cursor errors
			return await ctx.db
				.query("agentRuns")
				.order("desc")
				.filter(() => false) // Always returns empty
				.paginate({ ...args.paginationOpts, cursor: null }); // Reset cursor for empty result
		}
		
		// Collect all matching runs first (required for session filtering)
		const allRuns = await ctx.db
			.query("agentRuns")
			.withIndex("by_session", (q) => q.eq("sessionId", sessionId))
			.order("desc")
			.collect();
		
		// Manual pagination - reset cursor if it's from a different query (session changed)
		const pageSize = args.paginationOpts.numItems;
		let cursorNum = 0;
		
		// Try to parse cursor, but reset if invalid or from different session
		if (args.paginationOpts.cursor) {
			const parsed = Number.parseInt(args.paginationOpts.cursor, 10);
			if (!Number.isNaN(parsed) && parsed >= 0 && parsed < allRuns.length) {
				cursorNum = parsed;
			}
		}
		
		const endIndex = cursorNum + pageSize;
		const page = allRuns.slice(cursorNum, endIndex);
		const isDone = endIndex >= allRuns.length;
		
		return {
			page,
			continueCursor: isDone ? null : String(endIndex),
			isDone,
		};
	},
});
