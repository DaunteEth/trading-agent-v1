import { internal } from "../_generated/api";
import { internalMutation } from "../_generated/server";

export const runDailyAnalysis = internalMutation({
	args: {},
	handler: async (ctx) => {
		// Check if bot is running - only analyze when bot is active
		const botState = await ctx.db.query("botControl").first();
		if (!botState?.isRunning) {
			console.log("[DailyAnalysis] Bot not running, skipping analysis");
			return;
		}
		
		const now = Date.now();
		const since = now - 24 * 60 * 60 * 1000;
		const sessionId = botState.sessionId;

		// Use pagination to fetch all trades in the time window for current session
		const tradesRaw: Array<{
			ts: number;
			coin: string;
			side: string;
			size: number;
			fillPrice: number;
			latencyMs: number;
			rationale: string;
			filters?: string;
			realizedPnl?: number;
			positionSizeAfter?: number;
			lotsAfter?: string;
			cadence?: string;
			balanceAfter?: number;
			equityAfter?: number;
			openRiskAfter?: number;
		}> = [];
		let cursor: string | null = null;
		let isDone = false;

		while (!isDone) {
			let query = ctx.db
				.query("trades")
				.withIndex("by_ts", (q) => q.gte("ts", since));
			
			// Filter by sessionId if available
			if (sessionId) {
				// Get all trades matching time window, then filter by sessionId
				const result = await query.order("desc").collect();
				const filtered = result.filter(t => t.sessionId === sessionId);
				tradesRaw.push(...filtered.slice(0, 200));
				isDone = true; // Simplified - get all and filter
			} else {
				const result = await query.order("desc").paginate({ numItems: 200, cursor: cursor ?? null });
				tradesRaw.push(...result.page);
				cursor = result.continueCursor ?? null;
				isDone = result.isDone;
			}
		}

		const trades = tradesRaw.map(
			({
				ts,
				coin,
				side,
				size,
				fillPrice,
				latencyMs,
				rationale,
				filters,
				realizedPnl,
				positionSizeAfter,
				lotsAfter,
				cadence,
				balanceAfter,
				equityAfter,
				openRiskAfter,
			}) => ({
				ts,
				coin,
				side,
				size,
				fillPrice,
				latencyMs,
				rationale,
				filters,
				realizedPnl,
				positionSizeAfter,
				lotsAfter,
				cadence,
				balanceAfter,
				equityAfter,
				openRiskAfter,
			}),
		);

		await ctx.runMutation(
			internal.metrics.computeMetrics.computeAndStoreMetrics,
			{
				period: "24h",
				trades,
			},
		);
	},
});
