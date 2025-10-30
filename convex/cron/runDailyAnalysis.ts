import { internal } from "../_generated/api";
import { internalMutation } from "../_generated/server";

export const runDailyAnalysis = internalMutation({
	args: {},
	handler: async (ctx) => {
		const now = Date.now();
		const since = now - 24 * 60 * 60 * 1000;

		// Use pagination to fetch all trades in the time window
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
			const result = await ctx.db
				.query("trades")
				.withIndex("by_ts", (q) => q.gte("ts", since))
				.order("desc")
				.paginate({ numItems: 200, cursor: cursor ?? null });
			
			tradesRaw.push(...result.page);
			cursor = result.continueCursor ?? null;
			isDone = result.isDone;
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
