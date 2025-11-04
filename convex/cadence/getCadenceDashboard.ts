import { v } from "convex/values";
import { query } from "../_generated/server";

export const getCadenceDashboard = query({
  args: {
    coin: v.string(),
    lookbackMs: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    // Get current session - only show cadence summaries from active session
    const botState = await ctx.db.query("botControl").first();
    const sessionId = botState?.isRunning ? botState.sessionId : null;
    
    const lookback = args.lookbackMs ?? 60 * 60 * 1000;
    const since = Date.now() - lookback;

    // Query cadence summaries and filter by sessionId
    let rows = await ctx.db
      .query("cadenceSummaries")
      .withIndex("by_coin_cadence_ts", (q) => q.eq("coin", args.coin))
      .filter((q) => q.gte(q.field("timestamp"), since))
      .order("desc")
      .collect();
    
    // Filter by sessionId if bot is running
    if (sessionId) {
      rows = rows.filter(r => r.sessionId === sessionId);
    } else {
      // No active session - return empty
      rows = [];
    }
    
    // Limit to 500 most recent
    rows = rows.slice(0, 500);

    const grouped = rows.reduce(
      (acc, row) => {
        const bucket = row.cadence;
        const entry = acc[bucket];
        entry.decisions += row.decisions;
        entry.holds += row.holds;
        entry.backpressureSamples.push(row.backpressure);
        return acc;
      },
      {
        high: { decisions: 0, holds: 0, backpressureSamples: [] as typeof rows[number]["backpressure"][] },
        medium: { decisions: 0, holds: 0, backpressureSamples: [] as typeof rows[number]["backpressure"][] },
      },
    );

    const summarizeBackpressure = (
      samples: typeof rows[number]["backpressure"][],
    ) => {
      if (!samples.length) {
        return {
          level: "low" as const,
          warnings: 0,
          avgQueueLength: 0,
          avgDrops: 0,
        };
      }
      const levels = samples.map((s) => s.level);
      const warnings = samples.reduce((sum, s) => sum + s.warnings, 0);
      const avgQueueLength =
        samples.reduce((sum, s) => sum + (s.queueLength ?? 0), 0) /
        samples.length;
      const avgDrops =
        samples.reduce((sum, s) => sum + (s.dropsLastSecond ?? 0), 0) /
        samples.length;
      const level = levels.includes("high")
        ? "high"
        : levels.includes("medium")
        ? "medium"
        : "low";
      return { level, warnings, avgQueueLength, avgDrops };
    };

    return {
      coin: args.coin,
      since,
      high: {
        decisions: grouped.high.decisions,
        holds: grouped.high.holds,
        backpressure: summarizeBackpressure(grouped.high.backpressureSamples),
      },
      medium: {
        decisions: grouped.medium.decisions,
        holds: grouped.medium.holds,
        backpressure: summarizeBackpressure(grouped.medium.backpressureSamples),
      },
    };
  },
});
