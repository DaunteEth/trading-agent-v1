import { v } from "convex/values";
import { mutation } from "../_generated/server";

/**
 * Batch store historical candles for backtesting
 * Called by historical-recorder.ts when batch size is reached
 */
export const storeCandles = mutation({
	args: {
		candles: v.array(
			v.object({
				coin: v.string(),
				timeframe: v.union(
					v.literal("1min"),
					v.literal("3min"),
					v.literal("1hour"),
					v.literal("4hour"),
				),
				timestamp: v.number(),
				open: v.number(),
				high: v.number(),
				low: v.number(),
				close: v.number(),
				volume: v.number(),
			}),
		),
	},
	handler: async (ctx, args) => {
		// Insert candles in batch - Convex handles deduplication by unique index
		for (const candle of args.candles) {
			// Check if candle already exists (by coin, timeframe, timestamp)
			const existing = await ctx.db
				.query("historicalCandles")
				.withIndex("by_coin_timeframe_ts", (q) =>
					q
						.eq("coin", candle.coin)
						.eq("timeframe", candle.timeframe)
						.eq("timestamp", candle.timestamp),
				)
				.first();

			if (!existing) {
				await ctx.db.insert("historicalCandles", candle);
			}
			// If exists, skip (don't overwrite - preserves data integrity)
		}

		return { stored: args.candles.length };
	},
});

