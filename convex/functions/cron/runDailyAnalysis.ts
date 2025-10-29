import { internal } from "../../_generated/api";
import { internalMutation } from "../../_generated/server";

export const runDailyAnalysis = internalMutation({
	args: {},
	handler: async (ctx) => {
		const now = Date.now();
		const since = now - 24 * 60 * 60 * 1000;

		const tradesRaw = await ctx.db
			.query("trades")
			.withIndex("by_ts", (q) => q.gte("ts", since))
			.order("desc")
			.collect();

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
			internal.functions.metrics.computeMetrics.computeAndStoreMetrics,
			{
				period: "24h",
				trades,
			},
		);
	},
});
