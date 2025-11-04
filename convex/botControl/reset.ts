import { mutation } from "../_generated/server";

/**
 * Reset bot control state to PAUSED
 * Use this when restarting the system fresh
 */
export const resetToPaused = mutation({
	handler: async (ctx) => {
		// Delete all existing bot control states
		const existing = await ctx.db.query("botControl").collect();
		for (const state of existing) {
			await ctx.db.delete(state._id);
		}

		// Create fresh PAUSED state
		const now = Date.now();
		const sessionId = `session_${now}_${Math.random().toString(36).substr(2, 9)}`;
		await ctx.db.insert("botControl", {
			isRunning: false,
			startedAt: now, // Set to now for tracking, but isRunning=false means paused
			stoppedAt: undefined,
			sessionId,
		});

		console.log(`[BotControl] Reset to PAUSED - Session: ${sessionId}`);
		return { success: true, sessionId };
	},
});

