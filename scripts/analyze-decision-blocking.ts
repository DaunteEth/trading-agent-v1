import { config as loadEnv } from "dotenv";
import { ConvexHttpClient } from "convex/browser";
import { api } from "../convex/_generated/api";
import { validateTimestampOrder } from "../bot-core/lib/timestamp-utils";

loadEnv({ path: ".env.local", override: false });

interface AgentRunSnapshot {
	canonicalSymbol?: string;
	coin?: string;
	quote?: {
		updatedAt?: number;
	};
	prices?: number[];
	backpressure?: string;
	cadence?: string;
}

interface SnapshotFilters {
	riskRewardGate?: boolean;
	openRiskGate?: boolean;
	volatilityGate?: boolean;
	historyGate?: boolean;
	momentumGate?: boolean;
	riskRewardRatio?: number | null;
	openRiskFraction?: number | null;
	volatility?: number;
	historySamples?: number;
	historyDurationSec?: number;
	cooldownActive?: boolean;
	momentumShort?: number;
	momentumLong?: number;
	signal?: string;
	confidence?: number;
}

async function main() {
	const url = process.env.CONVEX_URL;
	if (!url) {
		throw new Error("CONVEX_URL is not defined");
	}
	const client = new ConvexHttpClient(url);

	console.log("=== Analyzing Trading Bot Decision Blocking Issues ===\n");

	// 1. Get recent trades
	console.log("1. Recent Trades (last 50):");
	const tradesResult = await client.query(api.trades.getRecentTrades.getRecentTrades, {
		limit: 50,
	});
	const trades = tradesResult.trades;
	console.log(`   Found ${trades.length} trades`);
	if (trades.length > 0) {
		const recentTrade = trades[0];
		console.log(`   Most recent: ${recentTrade.side} ${recentTrade.size} ${recentTrade.coin} @ ${recentTrade.fillPrice}`);
		console.log(`   Timestamp: ${new Date(recentTrade.ts).toISOString()}`);
		console.log(`   Cadence: ${recentTrade.cadence ?? "unknown"}`);
	}

	// 2. Get cadence summaries
	console.log("\n2. Cadence Summaries (last 24h):");
	const sinceTs = Date.now() - 24 * 60 * 60 * 1000;
	const summaries = await client.query(
		api.cadence.getRecentSummaries.getRecentSummaries,
		{
			sinceTs,
			limit: 1000,
		},
	);
	console.log(`   Found ${summaries.length} summaries`);
	const totalDecisions = summaries.reduce((acc, s) => acc + s.decisions, 0);
	const totalHolds = summaries.reduce((acc, s) => acc + s.holds, 0);
	console.log(`   Total decisions: ${totalDecisions}`);
	console.log(`   Total holds: ${totalHolds}`);
	console.log(`   Decision rate: ${totalDecisions + totalHolds > 0 ? ((totalDecisions / (totalDecisions + totalHolds)) * 100).toFixed(2) : 0}%`);

	// Group by coin
	const byCoin = new Map<string, { decisions: number; holds: number }>();
	for (const summary of summaries) {
		const existing = byCoin.get(summary.coin) || { decisions: 0, holds: 0 };
		existing.decisions += summary.decisions;
		existing.holds += summary.holds;
		byCoin.set(summary.coin, existing);
	}
	console.log("\n   By coin:");
	for (const [coin, stats] of Array.from(byCoin.entries()).sort((a, b) => b[1].holds - a[1].holds)) {
		const total = stats.decisions + stats.holds;
		console.log(`   ${coin}: ${stats.decisions} decisions, ${stats.holds} holds (${total > 0 ? ((stats.holds / total) * 100).toFixed(1) : 0}% hold rate)`);
	}

	// 3. Get agent runs with HOLD decisions
	console.log("\n3. Agent Runs Analysis (last 100):");
	const agentRuns = await client.query(api.agents.getAgentRuns.getAgentRuns, {
		limit: 100,
	});
	console.log(`   Found ${agentRuns.length} agent runs`);

	// Analyze snapshot data
	const gateStats = {
		riskRewardGate: 0,
		openRiskGate: 0,
		volatilityGate: 0,
		historyGate: 0,
		momentumGate: 0,
		cooldownActive: 0,
		unknown: 0,
	};

	const riskRewardRatios: number[] = [];
	const openRiskFractions: number[] = [];
	const volatilities: number[] = [];
	const historySamples: number[] = [];
	const momentumShorts: number[] = [];
	const momentumLongs: number[] = [];
	const timestampIssues: Array<{ coin: string; issue: string }> = [];

	for (const run of agentRuns) {
		try {
			const snapshot = JSON.parse(run.snapshot) as AgentRunSnapshot & {
				filters?: SnapshotFilters;
			};
			const filters = snapshot.filters || ({} as SnapshotFilters);

			// Check which gates are active
			if (filters.riskRewardGate) gateStats.riskRewardGate++;
			if (filters.openRiskGate) gateStats.openRiskGate++;
			if (filters.volatilityGate) gateStats.volatilityGate++;
			if (filters.historyGate) gateStats.historyGate++;
			if (filters.momentumGate) gateStats.momentumGate++;
			if (filters.cooldownActive) gateStats.cooldownActive++;

			// Collect metrics
			if (filters.riskRewardRatio !== null && filters.riskRewardRatio !== undefined) {
				riskRewardRatios.push(filters.riskRewardRatio);
			}
			if (filters.openRiskFraction !== null && filters.openRiskFraction !== undefined) {
				openRiskFractions.push(filters.openRiskFraction);
			}
			if (filters.volatility !== undefined) {
				volatilities.push(filters.volatility);
			}
			if (filters.historySamples !== undefined) {
				historySamples.push(filters.historySamples);
			}
			if (filters.momentumShort !== undefined) {
				momentumShorts.push(filters.momentumShort);
			}
			if (filters.momentumLong !== undefined) {
				momentumLongs.push(filters.momentumLong);
			}

			// Validate timestamp consistency from snapshot prices
			const prices = snapshot.prices;
			if (prices && prices.length > 1) {
				// Try to reconstruct timestamps (approximate based on quote update time)
				const quoteTime = snapshot.quote?.updatedAt;
				if (quoteTime) {
					// Assuming prices are in chronological order, estimate timestamps
					// This is approximate - real timestamps would come from marketState
					const estimatedTimestamps = prices.map((_, i) => {
						// Rough estimate: assume 1 second between samples
						return quoteTime - (prices.length - 1 - i) * 1000;
					});
					const orderCheck = validateTimestampOrder(estimatedTimestamps);
					if (!orderCheck.isValid) {
						timestampIssues.push({
							coin: snapshot.coin || run.coin,
							issue: `Timestamp ordering issue at index ${orderCheck.firstOutOfOrderIndex}`,
						});
					}
				}
			}
		} catch (error) {
			gateStats.unknown++;
		}
	}

	console.log("\n   Gate blocking statistics:");
	console.log(`   Risk/Reward Gate: ${gateStats.riskRewardGate}`);
	console.log(`   Open Risk Gate: ${gateStats.openRiskGate}`);
	console.log(`   Volatility Gate: ${gateStats.volatilityGate}`);
	console.log(`   History Gate: ${gateStats.historyGate}`);
	console.log(`   Momentum Gate: ${gateStats.momentumGate}`);
	console.log(`   Cooldown Active: ${gateStats.cooldownActive}`);
	console.log(`   Unknown/Parse errors: ${gateStats.unknown}`);

	if (riskRewardRatios.length > 0) {
		const avgRR = riskRewardRatios.reduce((a, b) => a + b, 0) / riskRewardRatios.length;
		const minRR = Math.min(...riskRewardRatios);
		const maxRR = Math.max(...riskRewardRatios);
		console.log(`\n   Risk/Reward Ratios: avg=${avgRR.toFixed(3)}, min=${minRR.toFixed(3)}, max=${maxRR.toFixed(3)}`);
		console.log(`   Count below 2.0: ${riskRewardRatios.filter((r) => r < 2.0).length}`);
		console.log(`   Count below 3.0: ${riskRewardRatios.filter((r) => r < 3.0).length}`);
	}

	if (openRiskFractions.length > 0) {
		const avgOpenRisk = openRiskFractions.reduce((a, b) => a + b, 0) / openRiskFractions.length;
		const maxOpenRisk = Math.max(...openRiskFractions);
		console.log(`\n   Open Risk Fractions: avg=${avgOpenRisk.toFixed(3)}, max=${maxOpenRisk.toFixed(3)}`);
	}

	if (volatilities.length > 0) {
		const avgVol = volatilities.reduce((a, b) => a + b, 0) / volatilities.length;
		const minVol = Math.min(...volatilities);
		const maxVol = Math.max(...volatilities);
		console.log(`\n   Volatilities: avg=${avgVol.toFixed(5)}, min=${minVol.toFixed(5)}, max=${maxVol.toFixed(5)}`);
	}

	if (historySamples.length > 0) {
		const avgSamples = historySamples.reduce((a, b) => a + b, 0) / historySamples.length;
		const minSamples = Math.min(...historySamples);
		console.log(`\n   History Samples: avg=${avgSamples.toFixed(1)}, min=${minSamples}`);
	}

	if (timestampIssues.length > 0) {
		console.log(`\n   Timestamp Issues Detected: ${timestampIssues.length}`);
		for (const issue of timestampIssues.slice(0, 5)) {
			console.log(`     - ${issue.coin}: ${issue.issue}`);
		}
	}

	console.log("\n=== Analysis Complete ===");
}

main().catch((err) => {
	console.error(err);
	process.exit(1);
});

