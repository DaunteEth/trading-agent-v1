import { v } from "convex/values";
import { query } from "../../_generated/server";

export const getAgentRuns = query({
	args: {
		limit: v.optional(v.number()),
	},
	handler: async (ctx, args) => {
		const limit = args.limit ?? 20;
		return await ctx.db.query("agentRuns").order("desc").take(limit);
	},
});
