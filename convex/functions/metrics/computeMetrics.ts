import { v } from "convex/values";
import { internalMutation } from "../../_generated/server";

export const computeAndStoreMetrics = internalMutation({
	args: {
		period: v.string(),
		trades: v.array(
			v.object({
				ts: v.number(),
				coin: v.string(),
				side: v.string(),
				size: v.number(),
				fillPrice: v.number(),
				latencyMs: v.optional(v.number()),
				rationale: v.string(),
				filters: v.optional(v.string()),
				realizedPnl: v.optional(v.number()),
				positionSizeAfter: v.optional(v.number()),
				lotsAfter: v.optional(v.string()),
				cadence: v.optional(v.string()),
				balanceAfter: v.optional(v.number()),
				equityAfter: v.optional(v.number()),
				openRiskAfter: v.optional(v.number()),
			}),
		),
		cadenceStats: v.optional(
			v.object({
				high: v.object({ decisions: v.number(), holds: v.number() }),
				medium: v.object({ decisions: v.number(), holds: v.number() }),
			}),
		),
		backpressure: v.optional(
			v.object({
				level: v.union(v.literal("low"), v.literal("medium"), v.literal("high")),
				warnings: v.number(),
				queueLength: v.optional(v.number()),
				dropsLastSecond: v.optional(v.number()),
			}),
		),
	},
	returns: v.object({
		trades: v.number(),
		wins: v.number(),
		losses: v.number(),
		pnl: v.number(),
		maxDrawdown: v.number(),
		avgLatencyMs: v.number(),
		utilization: v.number(),
	}),
	handler: async (ctx, args) => {
		const { trades, period, cadenceStats, backpressure } = args;
		let wins = 0;
		let losses = 0;
		let cumulativePnl = 0;
		let maxDrawdown = 0;
		let peakPnl = 0;
		let latencySum = 0;

		for (const trade of trades) {
			const realized =
				trade.realizedPnl ??
				(trade.side === "sell" ? trade.size * trade.fillPrice : 0);
			cumulativePnl += realized;
			if (cumulativePnl > peakPnl) peakPnl = cumulativePnl;
			const drawdown = peakPnl - cumulativePnl;
			if (drawdown > maxDrawdown) maxDrawdown = drawdown;
			latencySum += trade.latencyMs ?? 0;
			if (realized > 0) {
				wins += 1;
			} else if (realized < 0) {
				losses += 1;
			}
		}

		const avgLatencyMs = trades.length ? latencySum / trades.length : 0;
		const latestState = await ctx.db.query("botState").order("desc").first();
		const utilization =
			latestState && latestState.equity > 0
				? Math.min(1, latestState.openRisk / latestState.equity)
				: 0;

		const metrics = {
			trades: trades.length,
			wins,
			losses,
			pnl: cumulativePnl,
			maxDrawdown,
			avgLatencyMs,
			utilization,
		};

		await ctx.db.insert("analysisReports", {
			ts: Date.now(),
			period,
			metrics,
			commentary: undefined,
		});

		if (cadenceStats || backpressure) {
			await ctx.db.insert("cadenceSummaries", {
				timestamp: Date.now(),
				coin: "GLOBAL",
				cadence: "medium",
				decisions: cadenceStats?.medium.decisions ?? 0,
				holds: cadenceStats?.medium.holds ?? 0,
				backpressure: {
					level: backpressure?.level ?? "low",
					warnings: backpressure?.warnings ?? 0,
					queueLength: backpressure?.queueLength,
					dropsLastSecond: backpressure?.dropsLastSecond,
				},
			});
		}

		return metrics;
	},
});
