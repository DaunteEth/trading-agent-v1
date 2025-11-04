import { v } from "convex/values";
import { query } from "../_generated/server";

export const getRecentSummaries = query({
  args: {
    coin: v.optional(v.string()),
    cadence: v.optional(v.union(v.literal("high"), v.literal("medium"))),
    limit: v.optional(v.number()),
    sinceTs: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    // Get current session - only show summaries from active session
    const botState = await ctx.db.query("botControl").first();
    const sessionId = botState?.isRunning ? botState.sessionId : null;
    
    if (!sessionId) {
      // No active session - return empty
      return [];
    }
    
    const limit = args.limit ?? 100;
    const sinceTs = args.sinceTs ?? Date.now() - 60 * 60 * 1000;

    let queryBuilder = ctx.db.query("cadenceSummaries").order("desc");

    if (args.coin) {
      queryBuilder = queryBuilder.filter((q) =>
        q.eq(q.field("coin"), args.coin!),
      );
    }
    if (args.cadence) {
      queryBuilder = queryBuilder.filter((q) =>
        q.eq(q.field("cadence"), args.cadence!),
      );
    }

    queryBuilder = queryBuilder.filter((q) =>
      q.gte(q.field("timestamp"), sinceTs),
    );

    // Collect and filter by sessionId
    const summaries = await queryBuilder.collect();
    const filtered = summaries.filter(s => s.sessionId === sessionId);
    
    return filtered.slice(0, limit);
  },
});
