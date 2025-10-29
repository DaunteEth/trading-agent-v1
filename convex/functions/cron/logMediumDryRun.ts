import { internalMutation } from "../../_generated/server";

const DRY_RUN_COINS = ["ETH", "BTC"];

type HoldSnapshot = {
	signal: "HOLD";
	momentumShort: number;
	momentumLong: number;
	momentumScore: number;
	volatility: number;
	priceChangePct: number;
	confidence: number;
	cooldownActive: boolean;
	notes: string;
	targetPositionSize: number;
	historySamples: number;
	historyDurationSec: number;
	lastPrice: number;
	supportLevel: number | null;
	resistanceLevel: number | null;
	stopPrice: number | null;
	targetPrice: number | null;
	riskRewardRatio: number | null;
	openRiskFraction: number | null;
	riskRewardGate: boolean;
	openRiskGate: boolean;
};

function buildHoldSnapshot(coin: string, timestamp: number): HoldSnapshot {
	const basePrice = coin === "BTC" ? 62_000 : 3_200;
	const drift = Math.sin(timestamp / 60_000) * (coin === "BTC" ? 45 : 6);
	const lastPrice = basePrice + drift;

	return {
		signal: "HOLD",
		momentumShort: 0,
		momentumLong: 0,
		momentumScore: 0,
		volatility: 0.0004,
		priceChangePct: 0,
		confidence: 0,
		cooldownActive: false,
		notes: "Scheduled medium cadence dry-run snapshot.",
		targetPositionSize: 0,
		historySamples: 240,
		historyDurationSec: 600,
		lastPrice,
		supportLevel: lastPrice * 0.998,
		resistanceLevel: lastPrice * 1.001,
		stopPrice: lastPrice * 0.998,
		targetPrice: lastPrice * 1.001,
		riskRewardRatio: 1.5,
		openRiskFraction: 0,
		riskRewardGate: true,
		openRiskGate: false,
	};
}

export const logMediumCadenceDryRun = internalMutation({
	args: {},
	handler: async (ctx) => {
		const timestamp = Date.now();

		for (const coin of DRY_RUN_COINS) {
			const snapshot = buildHoldSnapshot(coin, timestamp);
			await ctx.db.insert("agentRuns", {
				timestamp,
				runId: `medium-dry-run-${coin}-${timestamp}`,
				coin,
				snapshot: JSON.stringify({
					cadence: "medium",
					filters: snapshot,
				}),
				rationale: `Scheduled medium cadence dry run for ${coin} – verifying HOLD formatter.`,
				toolCalls: [
					{
						name: "get_market_info",
						payload: JSON.stringify({
							coin,
							last: snapshot.lastPrice,
							bid: snapshot.lastPrice,
							ask: snapshot.lastPrice,
							updatedAt: timestamp,
						}),
					},
					{
						name: "compute_signal",
						payload: JSON.stringify(snapshot),
					},
				],
			});
		}
	},
});
