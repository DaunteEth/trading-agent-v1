import { v } from "convex/values";
import { mutation } from "../../_generated/server";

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
  },
  handler: async (ctx, args) => {
    await ctx.db.insert("cadenceSummaries", args);
  },
});
