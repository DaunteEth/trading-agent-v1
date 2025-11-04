import { query } from "../_generated/server";

/**
 * Get current session ID from bot control state
 * Returns null if bot is not running or no session exists
 */
export const getCurrentSession = query({
	args: {},
	handler: async (ctx) => {
		const state = await ctx.db.query("botControl").first();
		if (!state || !state.isRunning) {
			return null;
		}
		return state.sessionId;
	},
});

