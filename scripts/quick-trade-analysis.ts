#!/usr/bin/env tsx
/**
 * Quick Analysis Script for Convex Trade Data
 * 
 * Usage: pnpm exec tsx scripts/quick-trade-analysis.ts
 */

import { config as loadEnv } from "dotenv";
import { ConvexHttpClient } from "convex/browser";
import { api } from "../convex/_generated/api";

loadEnv({ path: ".env.local", override: false });

async function main() {
	const url = process.env.CONVEX_URL;
	if (!url) {
		console.error("❌ CONVEX_URL not found in .env.local");
		console.log("\nTo run this script:");
		console.log("1. Ensure .env.local exists with CONVEX_URL");
		console.log("2. Or set CONVEX_URL environment variable");
		process.exit(1);
	}

	const client = new ConvexHttpClient(url);
	console.log("🔍 Analyzing Trading Bot Production Data...\n");

	try {
		// 1. Recent trades
		console.log("📊 Recent Trades Analysis:");
		const tradesResult = await client.query(api.trades.getRecentTrades.getRecentTrades, {
			limit: 100,
		});
		const trades = tradesResult.trades;

		if (trades.length === 0) {
			console.log("   ⚠️  No trades found in database");
			return;
		}

		console.log(`   Found ${trades.length} recent trades\n`);

		// Trade distribution
		const bySide = { buy: 0, sell: 0 };
		const byCoin = new Map<string, number>();
		const withFilters = trades.filter((t) => t.filters && t.filters !== "null").length;
		const tradeTimestamps = trades.map((t) => t.ts).sort((a, b) => a - b);

		for (const trade of trades) {
			bySide[trade.side as "buy" | "sell"]++;
			byCoin.set(trade.coin, (byCoin.get(trade.coin) || 0) + 1);
		}

		console.log("   Trade Distribution:");
		console.log(`   - BUY:  ${bySide.buy} (${((bySide.buy / trades.length) * 100).toFixed(1)}%)`);
		console.log(`   - SELL: ${bySide.sell} (${((bySide.sell / trades.length) * 100).toFixed(1)}%)`);
		console.log(`   - Filters populated: ${withFilters}/${trades.length} (${((withFilters / trades.length) * 100).toFixed(1)}%)`);

		console.log("\n   By Coin:");
		for (const [coin, count] of Array.from(byCoin.entries()).sort((a, b) => b[1] - a[1])) {
			console.log(`   - ${coin}: ${count} trades`);
		}

		// Time analysis
		if (tradeTimestamps.length > 1) {
			const oldest = tradeTimestamps[0];
			const newest = tradeTimestamps[tradeTimestamps.length - 1];
			const spanMs = newest - oldest;
			const spanHours = spanMs / (1000 * 60 * 60);
			const avgIntervalMs = spanMs / (tradeTimestamps.length - 1);
			const avgIntervalMinutes = avgIntervalMs / (1000 * 60);

			console.log(`\n   Time Analysis:`);
			console.log(`   - Oldest trade: ${new Date(oldest).toISOString()}`);
			console.log(`   - Newest trade: ${new Date(newest).toISOString()}`);
			console.log(`   - Time span: ${spanHours.toFixed(1)} hours`);
			console.log(`   - Avg interval: ${avgIntervalMinutes.toFixed(1)} minutes`);
		}

		// 2. Recent agent runs
		console.log("\n🤖 Recent Agent Runs:");
		const agentRuns = await client.query(api.agents.getAgentRuns.getAgentRuns, {
			limit: 50,
		});
		console.log(`   Found ${agentRuns.length} recent runs`);

		// Parse snapshots to check filters
		let snapshotCount = 0;
		let filtersFound = 0;
		const gateStats = {
			riskRewardGate: 0,
			openRiskGate: 0,
			volatilityGate: 0,
			historyGate: 0,
			momentumGate: 0,
		};

		for (const run of agentRuns) {
			try {
				const snapshot = JSON.parse(run.snapshot);
				snapshotCount++;
				if (snapshot.filters) {
					filtersFound++;
					const filters = snapshot.filters;
					if (filters.riskRewardGate) gateStats.riskRewardGate++;
					if (filters.openRiskGate) gateStats.openRiskGate++;
					if (filters.volatilityGate) gateStats.volatilityGate++;
					if (filters.historyGate) gateStats.historyGate++;
					if (filters.momentumGate) gateStats.momentumGate++;
				}
			} catch (e) {
				// Invalid JSON, skip
			}
		}

		console.log(`   Snapshots parsed: ${snapshotCount}`);
		console.log(`   Filters found: ${filtersFound}`);
		if (filtersFound > 0) {
			console.log("\n   Gate Blocking Statistics:");
			console.log(`   - Risk/Reward Gate: ${gateStats.riskRewardGate}`);
			console.log(`   - Open Risk Gate: ${gateStats.openRiskGate}`);
			console.log(`   - Volatility Gate: ${gateStats.volatilityGate}`);
			console.log(`   - History Gate: ${gateStats.historyGate}`);
			console.log(`   - Momentum Gate: ${gateStats.momentumGate}`);
		}

		// 3. Cadence summaries
		console.log("\n⏱️  Cadence Summaries (last 24h):");
		const sinceTs = Date.now() - 24 * 60 * 60 * 1000;
		const summaries = await client.query(
			api.cadence.getRecentSummaries.getRecentSummaries,
			{ sinceTs, limit: 1000 },
		);

		if (summaries.length > 0) {
			const totalDecisions = summaries.reduce((acc, s) => acc + s.decisions, 0);
			const totalHolds = summaries.reduce((acc, s) => acc + s.holds, 0);
			const total = totalDecisions + totalHolds;
			const decisionRate = total > 0 ? (totalDecisions / total) * 100 : 0;

			console.log(`   Found ${summaries.length} summaries`);
			console.log(`   - Total decisions: ${totalDecisions}`);
			console.log(`   - Total holds: ${totalHolds}`);
			console.log(`   - Decision rate: ${decisionRate.toFixed(2)}%`);

			// Group by coin
			const byCoin = new Map<string, { decisions: number; holds: number }>();
			for (const summary of summaries) {
				const existing = byCoin.get(summary.coin) || { decisions: 0, holds: 0 };
				existing.decisions += summary.decisions;
				existing.holds += summary.holds;
				byCoin.set(summary.coin, existing);
			}

			console.log("\n   By Coin:");
			for (const [coin, stats] of Array.from(byCoin.entries()).sort((a, b) => b[1].holds - a[1].holds)) {
				const total = stats.decisions + stats.holds;
				const holdRate = total > 0 ? (stats.holds / total) * 100 : 0;
				console.log(`   - ${coin}: ${stats.decisions} decisions, ${stats.holds} holds (${holdRate.toFixed(1)}% hold rate)`);
			}
		} else {
			console.log("   ⚠️  No cadence summaries found");
		}

		// 4. Summary and recommendations
		console.log("\n📋 Summary & Recommendations:");
		
		if (bySide.buy === 0) {
			console.log("   ⚠️  CRITICAL: No BUY trades found!");
			console.log("      This suggests BUY signals are being blocked.");
			console.log("      Check:");
			console.log("      - Open risk / equity ratio (may be at limit)");
			console.log("      - Risk/reward ratios (may be below threshold)");
			console.log("      - Portfolio state (query botState)");
		}

		if (withFilters < trades.length * 0.5) {
			console.log("   ⚠️  WARNING: Filters field is empty for many trades");
			console.log("      This may indicate:");
			console.log("      - Data from before fixes were deployed");
			console.log("      - Snapshot serialization issue");
			console.log("      - Check executor.ts filter logging");
		}

		if (tradeTimestamps.length > 1) {
			const avgIntervalMinutes = (tradeTimestamps[tradeTimestamps.length - 1] - tradeTimestamps[0]) / (tradeTimestamps.length - 1) / (1000 * 60);
			if (avgIntervalMinutes > 60) {
				console.log(`   ⚠️  WARNING: Very low trade frequency (avg ${avgIntervalMinutes.toFixed(1)} min)`);
				console.log("      This suggests most cadence ticks result in HOLD.");
				console.log("      Review cadence summaries to understand blocking patterns.");
			}
		}

		console.log("\n   ✅ Next Steps:");
		console.log("      1. Run full analysis: pnpm exec tsx scripts/analyze-decision-blocking.ts");
		console.log("      2. Check bot state: Query botState.getLatest");
		console.log("      3. Review agent runs: Query agentRuns for HOLD rationales");
		console.log("      4. Check cadence dashboard: Query cadence.getCadenceDashboard for BTC");

	} catch (error) {
		console.error("❌ Error querying Convex:", error);
		if (error instanceof Error) {
			console.error(`   ${error.message}`);
		}
		process.exit(1);
	}
}

main().catch((err) => {
	console.error(err);
	process.exit(1);
});

