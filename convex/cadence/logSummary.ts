import { v } from "convex/values";
import { mutation } from "../_generated/server";

export const logCadenceSummary = mutation({
  args: {
    timestamp: v.number(),
    coin: v.string(),
    cadence: v.union(v.literal("high"), v.literal("medium")),
    decisions: v.number(),
    holds: v.number(),
    backpressure: v.object({
      level: v.union(v.literal("low"), v.literal("medium"), v.literal("high")),
      warnings: v.number(),
      queueLength: v.optional(v.number()),
      dropsLastSecond: v.optional(v.number()),
    }),
    sessionId: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    // Auto-attach sessionId if not provided and bot is running
    let sessionId = args.sessionId;
    if (!sessionId) {
      const botState = await ctx.db.query("botControl").first();
      if (botState?.isRunning) {
        sessionId = botState.sessionId;
      }
    }
    
    await ctx.db.insert("cadenceSummaries", {
      ...args,
      sessionId,
    });
  },
});
