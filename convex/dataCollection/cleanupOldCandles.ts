import { v } from "convex/values";
import { mutation } from "../_generated/server";

/**
 * Cleanup old historical candles (>30 days)
 * Called periodically by historical-recorder.ts
 */
export const cleanupOldCandles = mutation({
	args: {
		cutoffTimestamp: v.number(),
	},
	handler: async (ctx, args) => {
		// Find all candles older than cutoff
		const oldCandles = await ctx.db
			.query("historicalCandles")
			.withIndex("by_ts", (q) => q.lt("timestamp", args.cutoffTimestamp))
			.collect();

		// Delete in batches to avoid overwhelming Convex
		const BATCH_SIZE = 100;
		let deleted = 0;

		try {
			for (let i = 0; i < oldCandles.length; i += BATCH_SIZE) {
				const batch = oldCandles.slice(i, i + BATCH_SIZE);
				await Promise.all(batch.map((candle) => ctx.db.delete(candle._id)));
				deleted += batch.length;
			}
		} catch (error) {
			console.error(`[CleanupOldCandles] Error deleting batch: ${error}`);
			// Return partial count if deletion fails partway through
		}

		return { deleted };
	},
});

