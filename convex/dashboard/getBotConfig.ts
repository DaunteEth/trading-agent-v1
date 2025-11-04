import { query } from "../_generated/server";

/**
 * Get bot configuration for display (read-only)
 * Reads from botConfig table which is populated by bot-core on startup
 */
export const getBotConfig = query({
	args: {},
	handler: async (ctx) => {
		// Get latest config entry
		const config = await ctx.db
			.query("botConfig")
			.order("desc")
			.first();
		
		if (!config) {
			return null;
		}
		
		return {
			paperStartingBalance: config.paperStartingBalance,
			strategy: config.strategy,
			risk: config.risk,
			cadence: config.cadence,
			features: config.features ?? {
				cooldownEnabled: false, // Default to disabled
				staleDataEnabled: true,
			},
		};
	},
});

