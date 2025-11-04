import { v } from "convex/values";
import { query } from "../_generated/server";

/**
 * Get historical candles for backtesting
 * Returns candles for a specific coin and timeframe within a date range
 */
export const getHistoricalCandles = query({
	args: {
		coin: v.string(),
		timeframe: v.union(
			v.literal("1min"),
			v.literal("3min"),
			v.literal("1hour"),
			v.literal("4hour"),
		),
		startTimestamp: v.number(),
		endTimestamp: v.number(),
		limit: v.optional(v.number()),
	},
	returns: v.array(
		v.object({
			timestamp: v.number(),
			open: v.number(),
			high: v.number(),
			low: v.number(),
			close: v.number(),
			volume: v.number(),
		}),
	),
	handler: async (ctx, args) => {
		const limit = Math.min(args.limit ?? 10000, 50000); // Max 50k candles

		const candles = await ctx.db
			.query("historicalCandles")
			.withIndex("by_coin_timeframe_ts", (q) =>
				q
					.eq("coin", args.coin)
					.eq("timeframe", args.timeframe)
					.gte("timestamp", args.startTimestamp)
					.lt("timestamp", args.endTimestamp),
			)
			.order("asc")
			.take(limit);

		return candles.map((c) => ({
			timestamp: c.timestamp,
			open: c.open,
			high: c.high,
			low: c.low,
			close: c.close,
			volume: c.volume,
		}));
	},
});

