import { internalMutation } from "../../_generated/server";

export const snapshotCadenceDiagnostics = internalMutation({
	args: {},
	handler: async (ctx) => {
		const state = (globalThis as Record<string, unknown>)
			.__HYPERLIQUID_RUNNER__ as
			| undefined
			| {
					coins: string[];
					stats: Record<string, { decisions: number; holds: number }>;
					backpressure: {
						level: "low" | "medium" | "high";
						warnings: number;
						metrics?: {
							queueLength?: number;
							dropsLastSecond?: number;
						};
					};
			  };

		if (!state) {
			return;
		}

		const { coins, stats, backpressure } = state;
		for (const coin of coins) {
			await ctx.db.insert("cadenceSummaries", {
				timestamp: Date.now(),
				coin,
				cadence: "medium",
				decisions: stats.medium?.decisions ?? 0,
				holds: stats.medium?.holds ?? 0,
				backpressure: {
					level: backpressure.level,
					warnings: backpressure.warnings,
					queueLength: backpressure.metrics?.queueLength,
					dropsLastSecond: backpressure.metrics?.dropsLastSecond,
				},
			});
		}
	},
});
