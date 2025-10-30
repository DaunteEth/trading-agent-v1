#!/usr/bin/env tsx
/**
 * Production Data Analysis Script
 * 
 * Queries Convex production data to analyze:
 * - Recent trades and their outcomes
 * - Cadence summaries (decisions vs holds)
 * - Agent runs and their rationales
 * - Blocking patterns and gate violations
 * - Timestamp consistency
 * - Risk/reward distributions
 */

import "dotenv/config";
import { ConvexHttpClient } from "convex/browser";
import { api } from "../convex/_generated/api";

interface AnalysisResult {
	trades: {
		total: number;
		byCoin: Record<string, number>;
		bySide: { buy: number; sell: number };
		avgPnL: number;
		winRate: number;
		recentTrades: Array<{
			coin: string;
			side: string;
			size: number;
			fillPrice: number;
			realizedPnl: number;
			ts: number;
			rationale: string;
		}>;
	};
	cadenceSummaries: {
		total: number;
		byCadence: {
			high: { decisions: number; holds: number; total: number };
			medium: { decisions: number; holds: number; total: number };
		};
		backpressure: {
			low: number;
			medium: number;
			high: number;
		};
		recentSummaries: Array<{
			coin: string;
			cadence: string;
			decisions: number;
			holds: number;
			timestamp: number;
			backpressureLevel: string;
		}>;
	};
	agentRuns: {
		total: number;
		recentRuns: Array<{
			coin: string;
			timestamp: number;
			rationale: string;
			toolCalls: number;
		}>;
		byCoin: Record<string, number>;
	};
	blockingPatterns: {
		gateViolations: Record<string, number>;
		commonHoldReasons: Array<{ reason: string; count: number }>;
		riskRewardDistribution: {
			belowThreshold: number;
			aboveThreshold: number;
			missing: number;
		};
		timestampIssues: {
			outOfOrder: number;
			staleData: number;
		};
	};
	recommendations: string[];
}

async function analyzeProductionData(lookbackHours: number = 24): Promise<AnalysisResult> {
	const url = process.env.CONVEX_URL;
	if (!url) {
		throw new Error("CONVEX_URL is not defined in environment variables");
	}
	const convex = new ConvexHttpClient(url);
	const since = Date.now() - lookbackHours * 60 * 60 * 1000;

	console.log(`\n📊 Analyzing Convex production data (last ${lookbackHours} hours)...\n`);
	console.log(`Time range: ${new Date(since).toISOString()} to ${new Date().toISOString()}\n`);

	// Fetch trades with pagination
	console.log("📈 Fetching trades...");
	const trades: any[] = [];
	let tradesCursor: string | undefined = undefined;
	let tradesDone = false;

	while (!tradesDone) {
		const result = await convex.query(
			api.trades.getRecentTrades.getRecentTrades,
			{
				limit: 200,
				cursor: tradesCursor,
			},
		);
		trades.push(...result.trades.filter((t: any) => t.ts >= since));
		tradesCursor = result.continueCursor;
		tradesDone = result.isDone || (result.trades.length < 200);
	}

	console.log(`   Found ${trades.length} trades`);

	// Fetch cadence summaries
	console.log("⏱️  Fetching cadence summaries...");
	const sinceTs = Date.now() - lookbackHours * 60 * 60 * 1000;
	const cadenceSummaries = await convex.query(
		api.cadence.getRecentSummaries.getRecentSummaries,
		{
			sinceTs,
			limit: 1000,
		},
	);

	console.log(`   Found ${cadenceSummaries.length} cadence summaries`);

	// Fetch agent runs
	console.log("🤖 Fetching agent runs...");
	const agentRunsResult = await convex.query(
		api.agents.getAgentRuns.getAgentRuns,
		{
			limit: 500,
		},
	);
	const agentRuns = agentRunsResult.filter((r: any) => r.timestamp >= since);
	console.log(`   Found ${agentRuns.length} agent runs\n`);

	// Analyze trades
	const tradesByCoin: Record<string, number> = {};
	const tradesBySide = { buy: 0, sell: 0 };
	let totalPnL = 0;
	let wins = 0;
	let losses = 0;

	for (const trade of trades) {
		tradesByCoin[trade.coin] = (tradesByCoin[trade.coin] || 0) + 1;
		tradesBySide[trade.side] = (tradesBySide[trade.side] || 0) + 1;
		const pnl = trade.realizedPnl ?? 0;
		totalPnL += pnl;
		if (pnl > 0) wins++;
		if (pnl < 0) losses++;
	}

	// Analyze cadence summaries
	const cadenceStats = {
		high: { decisions: 0, holds: 0, total: 0 },
		medium: { decisions: 0, holds: 0, total: 0 },
	};
	const backpressureStats = { low: 0, medium: 0, high: 0 };

	for (const summary of cadenceSummaries) {
		if (summary.cadence === "high") {
			cadenceStats.high.decisions += summary.decisions ?? 0;
			cadenceStats.high.holds += summary.holds ?? 0;
			cadenceStats.high.total += (summary.decisions ?? 0) + (summary.holds ?? 0);
		} else if (summary.cadence === "medium") {
			cadenceStats.medium.decisions += summary.decisions ?? 0;
			cadenceStats.medium.holds += summary.holds ?? 0;
			cadenceStats.medium.total += (summary.decisions ?? 0) + (summary.holds ?? 0);
		}

		const bpLevel = summary.backpressure?.level ?? "low";
		backpressureStats[bpLevel] = (backpressureStats[bpLevel] || 0) + 1;
	}

	// Analyze agent runs for blocking patterns
	const gateViolations: Record<string, number> = {};
	const holdReasons: Record<string, number> = {};
	const riskRewardStats = { belowThreshold: 0, aboveThreshold: 0, missing: 0 };

	for (const run of agentRuns) {
		const rationale = run.rationale?.toLowerCase() || "";
		
		// Extract gate violations
		if (rationale.includes("riskrewardgate") || rationale.includes("risk/reward")) {
			gateViolations["riskRewardGate"] = (gateViolations["riskRewardGate"] || 0) + 1;
		}
		if (rationale.includes("openriskgate") || rationale.includes("open risk")) {
			gateViolations["openRiskGate"] = (gateViolations["openRiskGate"] || 0) + 1;
		}
		if (rationale.includes("volatilitygate") || rationale.includes("volatility")) {
			gateViolations["volatilityGate"] = (gateViolations["volatilityGate"] || 0) + 1;
		}
		if (rationale.includes("historygate") || rationale.includes("insufficient history")) {
			gateViolations["historyGate"] = (gateViolations["historyGate"] || 0) + 1;
		}
		if (rationale.includes("momentumgate") || rationale.includes("momentum")) {
			gateViolations["momentumGate"] = (gateViolations["momentumGate"] || 0) + 1;
		}

		// Extract risk/reward ratios
		const rrMatch = rationale.match(/risk[_-]?reward[:\s]+([0-9.]+)/i);
		if (rrMatch) {
			const rr = parseFloat(rrMatch[1]);
			if (rr >= 2) {
				riskRewardStats.aboveThreshold++;
			} else {
				riskRewardStats.belowThreshold++;
			}
		} else if (rationale.includes("rr=n/a") || rationale.includes("risk reward") && !rrMatch) {
			riskRewardStats.missing++;
		}

		// Extract hold reasons
		if (rationale.includes("hold")) {
			const holdMatch = rationale.match(/hold[:\s]+(.*?)(?:\n|$)/i);
			if (holdMatch) {
				const reason = holdMatch[1].trim().substring(0, 50);
				holdReasons[reason] = (holdReasons[reason] || 0) + 1;
			}
		}

		// Parse snapshot for gate info
		try {
			const snapshot = JSON.parse(run.snapshot || "{}");
			const filters = snapshot.filters || {};
			if (filters.riskRewardGate) gateViolations["riskRewardGate"] = (gateViolations["riskRewardGate"] || 0) + 1;
			if (filters.openRiskGate) gateViolations["openRiskGate"] = (gateViolations["openRiskGate"] || 0) + 1;
			if (filters.volatilityGate) gateViolations["volatilityGate"] = (gateViolations["volatilityGate"] || 0) + 1;
			if (filters.historyGate) gateViolations["historyGate"] = (gateViolations["historyGate"] || 0) + 1;
			if (filters.momentumGate) gateViolations["momentumGate"] = (gateViolations["momentumGate"] || 0) + 1;
		} catch {
			// Ignore parse errors
		}
	}

	// Parse trade filters for blocking patterns
	for (const trade of trades) {
		if (trade.filters) {
			try {
				const filters = JSON.parse(trade.filters);
				if (filters.riskRewardGate) gateViolations["riskRewardGate"] = (gateViolations["riskRewardGate"] || 0) + 1;
				if (filters.openRiskGate) gateViolations["openRiskGate"] = (gateViolations["openRiskGate"] || 0) + 1;
				if (filters.volatilityGate) gateViolations["volatilityGate"] = (gateViolations["volatilityGate"] || 0) + 1;
				if (filters.historyGate) gateViolations["historyGate"] = (gateViolations["historyGate"] || 0) + 1;
				if (filters.momentumGate) gateViolations["momentumGate"] = (gateViolations["momentumGate"] || 0) + 1;
			} catch {
				// Ignore parse errors
			}
		}
	}

	// Generate recommendations
	const recommendations: string[] = [];

	if (cadenceStats.high.holds > cadenceStats.high.decisions * 10) {
		recommendations.push("High cadence has excessive holds - consider relaxing volatility or momentum thresholds");
	}

	if (cadenceStats.medium.holds > cadenceStats.medium.decisions * 5) {
		recommendations.push("Medium cadence has high hold ratio - review risk/reward requirements");
	}

	if (gateViolations["riskRewardGate"] > gateViolations["openRiskGate"]) {
		recommendations.push(`Risk/reward gate is the primary blocker (${gateViolations["riskRewardGate"]} violations) - consider adjusting STRATEGY_MIN_RISK_REWARD`);
	}

	if (backpressureStats.high > backpressureStats.low) {
		recommendations.push("High backpressure detected - market data processing may be delayed");
	}

	if (trades.length === 0) {
		recommendations.push("⚠️  No trades executed - investigate blocking gates and thresholds");
	}

	if (riskRewardStats.belowThreshold > riskRewardStats.aboveThreshold) {
		recommendations.push(`Most risk/reward ratios below threshold (${riskRewardStats.belowThreshold} vs ${riskRewardStats.aboveThreshold}) - market conditions may require adjustment`);
	}

	// Sort hold reasons by frequency
	const sortedHoldReasons = Object.entries(holdReasons)
		.map(([reason, count]) => ({ reason, count }))
		.sort((a, b) => b.count - a.count)
		.slice(0, 10);

	return {
		trades: {
			total: trades.length,
			byCoin: tradesByCoin,
			bySide: tradesBySide,
			avgPnL: trades.length > 0 ? totalPnL / trades.length : 0,
			winRate: trades.length > 0 ? wins / trades.length : 0,
			recentTrades: trades
				.sort((a, b) => b.ts - a.ts)
				.slice(0, 20)
				.map((t) => ({
					coin: t.coin,
					side: t.side,
					size: t.size,
					fillPrice: t.fillPrice,
					realizedPnl: t.realizedPnl ?? 0,
					ts: t.ts,
					rationale: t.rationale.substring(0, 100),
				})),
		},
		cadenceSummaries: {
			total: cadenceSummaries.length,
			byCadence: cadenceStats,
			backpressure: backpressureStats,
			recentSummaries: cadenceSummaries
				.sort((a, b) => b.timestamp - a.timestamp)
				.slice(0, 20)
				.map((s) => ({
					coin: s.coin,
					cadence: s.cadence,
					decisions: s.decisions,
					holds: s.holds,
					timestamp: s.timestamp,
					backpressureLevel: s.backpressure?.level ?? "unknown",
				})),
		},
		agentRuns: {
			total: agentRuns.length,
			recentRuns: agentRuns
				.sort((a, b) => b.timestamp - a.timestamp)
				.slice(0, 20)
				.map((r) => ({
					coin: r.coin,
					timestamp: r.timestamp,
					rationale: r.rationale?.substring(0, 100) || "",
					toolCalls: r.toolCalls?.length || 0,
				})),
			byCoin: agentRuns.reduce((acc: Record<string, number>, r: any) => {
				acc[r.coin] = (acc[r.coin] || 0) + 1;
				return acc;
			}, {}),
		},
		blockingPatterns: {
			gateViolations,
			commonHoldReasons: sortedHoldReasons,
			riskRewardDistribution: riskRewardStats,
			timestampIssues: {
				outOfOrder: 0, // Would need to check timestamps
				staleData: 0, // Would need to check quote ages
			},
		},
		recommendations,
	};
}

function formatResults(result: AnalysisResult): void {
	console.log("=".repeat(80));
	console.log("📊 PRODUCTION DATA ANALYSIS RESULTS");
	console.log("=".repeat(80));

	console.log("\n📈 TRADES ANALYSIS");
	console.log("-".repeat(80));
	console.log(`Total Trades: ${result.trades.total}`);
	console.log(`Average P&L: $${result.trades.avgPnL.toFixed(2)}`);
	console.log(`Win Rate: ${(result.trades.winRate * 100).toFixed(1)}%`);
	console.log(`By Side: BUY=${result.trades.bySide.buy}, SELL=${result.trades.bySide.sell}`);
	console.log("\nTrades by Coin:");
	for (const [coin, count] of Object.entries(result.trades.byCoin).sort((a, b) => b[1] - a[1])) {
		console.log(`  ${coin}: ${count}`);
	}

	if (result.trades.recentTrades.length > 0) {
		console.log("\nRecent Trades (last 10):");
		for (const trade of result.trades.recentTrades.slice(0, 10)) {
			const time = new Date(trade.ts).toISOString();
			const pnl = trade.realizedPnl >= 0 ? `+$${trade.realizedPnl.toFixed(2)}` : `-$${Math.abs(trade.realizedPnl).toFixed(2)}`;
			console.log(`  ${time} | ${trade.side.toUpperCase()} ${trade.size} ${trade.coin} @ ${trade.fillPrice} | ${pnl}`);
		}
	}

	console.log("\n⏱️  CADENCE ANALYSIS");
	console.log("-".repeat(80));
	console.log(`Total Summaries: ${result.cadenceSummaries.total}`);
	console.log("\nHigh Cadence:");
	console.log(`  Decisions: ${result.cadenceSummaries.byCadence.high.decisions}`);
	console.log(`  Holds: ${result.cadenceSummaries.byCadence.high.holds}`);
	console.log(`  Hold Ratio: ${result.cadenceSummaries.byCadence.high.total > 0 ? ((result.cadenceSummaries.byCadence.high.holds / result.cadenceSummaries.byCadence.high.total) * 100).toFixed(1) : 0}%`);
	console.log("\nMedium Cadence:");
	console.log(`  Decisions: ${result.cadenceSummaries.byCadence.medium.decisions}`);
	console.log(`  Holds: ${result.cadenceSummaries.byCadence.medium.holds}`);
	console.log(`  Hold Ratio: ${result.cadenceSummaries.byCadence.medium.total > 0 ? ((result.cadenceSummaries.byCadence.medium.holds / result.cadenceSummaries.byCadence.medium.total) * 100).toFixed(1) : 0}%`);
	console.log("\nBackpressure Levels:");
	console.log(`  Low: ${result.cadenceSummaries.backpressure.low}`);
	console.log(`  Medium: ${result.cadenceSummaries.backpressure.medium}`);
	console.log(`  High: ${result.cadenceSummaries.backpressure.high}`);

	console.log("\n🤖 AGENT RUNS ANALYSIS");
	console.log("-".repeat(80));
	console.log(`Total Runs: ${result.agentRuns.total}`);
	console.log("\nRuns by Coin:");
	for (const [coin, count] of Object.entries(result.agentRuns.byCoin).sort((a, b) => b[1] - a[1])) {
		console.log(`  ${coin}: ${count}`);
	}

	console.log("\n🚫 BLOCKING PATTERNS");
	console.log("-".repeat(80));
	console.log("Gate Violations:");
	for (const [gate, count] of Object.entries(result.blockingPatterns.gateViolations).sort((a, b) => b[1] - a[1])) {
		console.log(`  ${gate}: ${count}`);
	}

	console.log("\nRisk/Reward Distribution:");
	console.log(`  Above Threshold (>=2): ${result.blockingPatterns.riskRewardDistribution.aboveThreshold}`);
	console.log(`  Below Threshold (<2): ${result.blockingPatterns.riskRewardDistribution.belowThreshold}`);
	console.log(`  Missing: ${result.blockingPatterns.riskRewardDistribution.missing}`);

	if (result.blockingPatterns.commonHoldReasons.length > 0) {
		console.log("\nCommon Hold Reasons:");
		for (const { reason, count } of result.blockingPatterns.commonHoldReasons.slice(0, 5)) {
			console.log(`  "${reason}" (${count}x)`);
		}
	}

	console.log("\n💡 RECOMMENDATIONS");
	console.log("-".repeat(80));
	if (result.recommendations.length === 0) {
		console.log("✅ No issues detected - system appears healthy");
	} else {
		for (const rec of result.recommendations) {
			console.log(`  • ${rec}`);
		}
	}

	console.log("\n" + "=".repeat(80));
}

async function main() {
	try {
		const lookbackHours = process.argv[2] ? parseInt(process.argv[2], 10) : 24;
		const result = await analyzeProductionData(lookbackHours);
		formatResults(result);

		// Export JSON for further analysis
		if (process.argv.includes("--json")) {
			console.log("\n📄 JSON Export:");
			console.log(JSON.stringify(result, null, 2));
		}
	} catch (error) {
		console.error("❌ Error analyzing production data:", error);
		if (error instanceof Error) {
			console.error("Message:", error.message);
			console.error("Stack:", error.stack);
		}
		process.exit(1);
	}
}

if (require.main === module) {
	main();
}

