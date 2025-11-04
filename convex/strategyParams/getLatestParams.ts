import { v } from "convex/values";
import { query } from "../_generated/server";

export const getLatestParams = query({
	args: {
		coin: v.string(),
	},
	handler: async (ctx, args) => {
		const latest = await ctx.db
			.query("strategyParams")
			.withIndex("by_coin_ts", (q) => q.eq("coin", args.coin))
			.order("desc")
			.first();

		return latest ?? null;
	},
});

