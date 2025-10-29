import { api } from "../../convex/_generated/api";
import { v4 as uuid } from "uuid";
import { config } from "../lib/config";
import { getConvexClient } from "../lib/convex-client";
import { computeStrategySnapshot } from "../strategy/tools";

const MOCK_DATA = {
	coin: "ETH",
	prices: [1000, 1002, 1008, 1010, 1007],
	timestamps: [0, 1, 2, 3, 4].map((i) => Date.now() + i * 1_000),
};

function computeMockSnapshot() {
	return computeStrategySnapshot({
		priceHistory: MOCK_DATA.prices,
		timestamps: MOCK_DATA.timestamps,
		cooldownUntil: null,
	});
}

async function logDryRun() {
	const snapshot = computeMockSnapshot();
	const convex = getConvexClient();

	await convex.mutation(api.functions.agents.logAgentRun.logAgentRun, {
		timestamp: Date.now(),
		runId: uuid(),
		coin: MOCK_DATA.coin,
		snapshot: JSON.stringify({
			prices: MOCK_DATA.prices,
			metrics: snapshot,
		}),
		rationale:
			"Dry-run rationale: momentum trending upward with acceptable volatility; entering simulated long position.",
		toolCalls: [
			{
				name: "get_market_info",
				latencyMs: 0,
				payload: JSON.stringify({
					coin: MOCK_DATA.coin,
					last: MOCK_DATA.prices.at(-1),
				}),
			},
			{
				name: "compute_signal",
				latencyMs: 0,
				payload: JSON.stringify(snapshot),
			},
			{
				name: "execute_trade",
				latencyMs: 0,
				payload: JSON.stringify({
					success: true,
					message: "Simulated BUY 0.5 ETH @ 1007",
				}),
			},
		],
	});

	console.log("Dry run rationale logged to Convex.", {
		runId: config.convexDeployment,
	});
}

void logDryRun();
