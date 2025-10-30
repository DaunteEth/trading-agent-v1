import { v } from "convex/values";
import { mutation } from "../_generated/server";
import type { MutationCtx } from "../_generated/server";
import type { Doc } from "../_generated/dataModel";

type ClearableTable =
  | "trades"
  | "botState"
  | "analysisReports"
  | "cadenceSummaries"
  | "agentRuns";

const CLEAR_TARGETS: ClearableTable[] = [
  "trades",
  "botState",
  "analysisReports",
  "cadenceSummaries",
  "agentRuns",
];

type ClearableDoc =
	| Doc<"trades">
	| Doc<"botState">
	| Doc<"analysisReports">
	| Doc<"cadenceSummaries">
	| Doc<"agentRuns">;

const DEFAULT_CHUNK_SIZE = 512;

async function clearTable(
	ctx: MutationCtx,
	table: ClearableTable,
	chunkSize: number,
) {
	let removed = 0;
	let batch: ClearableDoc[] = [];
	switch (table) {
		case "trades":
			batch = await ctx.db.query("trades").take(chunkSize);
			break;
		case "botState":
			batch = await ctx.db.query("botState").take(chunkSize);
			break;
		case "analysisReports":
			batch = await ctx.db.query("analysisReports").take(chunkSize);
			break;
		case "cadenceSummaries":
			batch = await ctx.db.query("cadenceSummaries").take(chunkSize);
			break;
		case "agentRuns":
			batch = await ctx.db.query("agentRuns").take(chunkSize);
			break;
		default:
			batch = [];
	}

	if (batch.length === 0) {
		return { removed, hasMore: false };
	}
	for (const doc of batch) {
		await ctx.db.delete(doc._id);
		removed += 1;
	}
	return { removed, hasMore: batch.length === chunkSize };
}

export const resetPaperState = mutation({
  args: {
    balance: v.optional(v.number()),
    tables: v.optional(v.array(v.string())),
    chunkSize: v.optional(v.number()),
  },
  returns: v.object({
    clearedCounts: v.record(v.string(), v.number()),
    balance: v.number(),
    pendingTables: v.array(v.string()),
    chunkSize: v.number(),
  }),
  handler: async (ctx, args) => {
    const desiredBalance = args.balance ?? 1_000;
    const chunkSize =
      args.chunkSize && args.chunkSize > 0 && args.chunkSize <= 2048
        ? Math.floor(args.chunkSize)
        : DEFAULT_CHUNK_SIZE;
    const queue =
      args.tables && args.tables.length
        ? args.tables.filter((table): table is ClearableTable =>
            (CLEAR_TARGETS as readonly string[]).includes(table),
          )
        : [...CLEAR_TARGETS];
    const shouldResetBotState = queue.includes("botState");

    const clearedCounts: Record<string, number> = {};
    let pendingTables: ClearableTable[] = [];

    if (queue.length === 0) {
      pendingTables = [];
    } else {
      const [table, ...rest] = queue;
      try {
        const { removed, hasMore } = await clearTable(ctx, table, chunkSize);
        clearedCounts[table] = removed;
        pendingTables = hasMore ? [table, ...rest] : rest;
      } catch (error) {
        throw new Error(
          `Failed to clear table ${table}: ${error instanceof Error ? error.message : String(error)}`,
        );
      }
    }

    if (shouldResetBotState && !pendingTables.includes("botState")) {
      await ctx.db.insert("botState", {
        ts: Date.now(),
        balance: desiredBalance,
        realizedPnl: 0,
        positions: {},
        openRisk: 0,
        equity: desiredBalance,
        markPrices: {},
      });
    }

    return {
      clearedCounts,
      balance: desiredBalance,
      pendingTables,
      chunkSize,
    };
  },
});
