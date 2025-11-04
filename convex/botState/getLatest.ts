import { query } from "../_generated/server";

export const getLatest = query({
	args: {},
	handler: async (ctx) => {
		const latest = await ctx.db
			.query("botState")
			.withIndex("by_ts")
			.order("desc")
			.first();
		return latest ?? null;
	},
});
