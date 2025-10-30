import { config as loadEnv } from "dotenv";
import { ConvexHttpClient } from "convex/browser";
import { api } from "../convex/_generated/api";

interface StrategySnapshot {
	signal: "BUY" | "SELL" | "HOLD";
	stopPrice: number | null;
	targetPrice: number | null;
	riskRewardRatio: number | null;
	lastPrice: number | null;
	[s: string]: unknown;
}

interface Trade {
	_id: string;
	ts: number;
	coin: string;
	side: "buy" | "sell";
	size: number;
	fillPrice: number;
	realizedPnl?: number;
	positionSizeAfter?: number;
	filters?: string;
	cadence?: string;
}

interface StopTargetMetrics {
	totalExits: number;
	stopHits: number;
	targetHits: number;
	partialExits: number;
	stopHitRate: number;
	targetHitRate: number;
	avgRealizedRR: number;
	byCoin: Record<
		string,
		{
			exits: number;
			stopHits: number;
			targetHits: number;
			partialExits: number;
			stopHitRate: number;
			targetHitRate: number;
		}
	>;
}

function parseFilters(filtersStr?: string): StrategySnapshot | null {
	if (!filtersStr) return null;
	try {
		return JSON.parse(filtersStr) as StrategySnapshot;
	} catch {
		return null;
	}
}

function isStopHit(sellTrade: Trade, buyFilters: StrategySnapshot | null): boolean {
	if (!buyFilters || !buyFilters.stopPrice) return false;
	
	// Stop hit if sell price is at or below stop price
	// Use a small tolerance (0.5%) to account for slippage
	const tolerance = buyFilters.stopPrice * 0.005;
	return sellTrade.fillPrice <= buyFilters.stopPrice + tolerance;
}

function isTargetHit(sellTrade: Trade, buyFilters: StrategySnapshot | null): boolean {
	if (!buyFilters || !buyFilters.targetPrice) return false;
	
	// Target hit if sell price is at or above target price
	// Use a small tolerance (0.5%) to account for slippage
	const tolerance = buyFilters.targetPrice * 0.005;
	return sellTrade.fillPrice >= buyFilters.targetPrice - tolerance;
}

function calculateRealizedRR(
	sellTrade: Trade,
	buyTrade: Trade,
	buyFilters: StrategySnapshot | null,
): number | null {
	if (!buyFilters || !buyFilters.stopPrice || !buyFilters.targetPrice) return null;
	if (!buyFilters.lastPrice) return null;

	const entryPrice = buyTrade.fillPrice;
	const exitPrice = sellTrade.fillPrice;
	const stopPrice = buyFilters.stopPrice;
	const targetPrice = buyFilters.targetPrice;

	// Calculate risk and reward from entry
	const risk = entryPrice - stopPrice;
	const reward = targetPrice - entryPrice;

	if (risk <= 0 || reward <= 0) return null;

	// Calculate realized risk/reward based on actual exit
	const realizedRisk = Math.max(0, entryPrice - exitPrice); // If we exited at a loss
	const realizedReward = Math.max(0, exitPrice - entryPrice); // If we exited at a profit

	// If we hit stop, R:R is negative (loss)
	if (exitPrice <= stopPrice) {
		return -realizedRisk / risk;
	}

	// If we hit target, R:R is positive (profit)
	if (exitPrice >= targetPrice) {
		return realizedReward / reward;
	}

	// Partial exit - calculate based on distance to stop/target
	const distanceToStop = exitPrice - stopPrice;
	const distanceToTarget = targetPrice - exitPrice;
	const totalDistance = targetPrice - stopPrice;

	if (totalDistance <= 0) return null;

	// Calculate position on the risk/reward scale
	const positionRatio = distanceToStop / totalDistance;
	return positionRatio * (reward / risk);
}

async function main() {
	loadEnv({ path: ".env.local", override: false });
	const url = process.env.CONVEX_URL;
	if (!url) {
		throw new Error("CONVEX_URL must be defined");
	}

	const client = new ConvexHttpClient(url);
	
	// Fetch all trades
	let allTrades: Trade[] = [];
	let cursor: string | undefined = undefined;
	let isDone = false;

	while (!isDone) {
		const result = await client.query(api.trades.getRecentTrades.getRecentTrades, {
			limit: 200,
			cursor,
		});
		allTrades = allTrades.concat(result.trades);
		isDone = result.isDone ?? true;
		cursor = result.continueCursor;
	}

	console.log(`Analyzing ${allTrades.length} trades for stop/target hits...\n`);

	// Group trades by coin and match buys to sells
	const tradesByCoin: Map<string, Trade[]> = new Map();
	for (const trade of allTrades) {
		if (!tradesByCoin.has(trade.coin)) {
			tradesByCoin.set(trade.coin, []);
		}
		tradesByCoin.get(trade.coin)!.push(trade);
	}

	const metrics: StopTargetMetrics = {
		totalExits: 0,
		stopHits: 0,
		targetHits: 0,
		partialExits: 0,
		stopHitRate: 0,
		targetHitRate: 0,
		avgRealizedRR: 0,
		byCoin: {},
	};

	const realizedRRs: number[] = [];

	// For each coin, match buys to sells chronologically
	for (const [coin, trades] of tradesByCoin.entries()) {
		const sortedTrades = [...trades].sort((a, b) => a.ts - b.ts);
		
		const coinMetrics = metrics.byCoin[coin] = {
			exits: 0,
			stopHits: 0,
			targetHits: 0,
			partialExits: 0,
			stopHitRate: 0,
			targetHitRate: 0,
		};

		// Match buys to sells
		let buyTrade: Trade | null = null;
		let buyFilters: StrategySnapshot | null = null;

		for (const trade of sortedTrades) {
			if (trade.side === "buy") {
				buyTrade = trade;
				buyFilters = parseFilters(trade.filters);
			} else if (trade.side === "sell" && buyTrade) {
				// This is an exit
				metrics.totalExits++;
				coinMetrics.exits++;

				// Check if position was fully closed
				const fullyClosed = trade.positionSizeAfter === 0 || trade.positionSizeAfter === undefined;

				if (!fullyClosed) {
					coinMetrics.partialExits++;
					metrics.partialExits++;
					// Don't classify partial exits as stop/target hits
					continue;
				}

				// Check stop/target hits
				const stopHit = isStopHit(trade, buyFilters);
				const targetHit = isTargetHit(trade, buyFilters);

				if (stopHit) {
					metrics.stopHits++;
					coinMetrics.stopHits++;
				} else if (targetHit) {
					metrics.targetHits++;
					coinMetrics.targetHits++;
				}

				// Calculate realized R:R
				const realizedRR = calculateRealizedRR(trade, buyTrade, buyFilters);
				if (realizedRR !== null) {
					realizedRRs.push(realizedRR);
				}

				// Reset buy trade after matching sell
				buyTrade = null;
				buyFilters = null;
			}
		}
	}

	// Calculate rates
	if (metrics.totalExits > metrics.partialExits) {
		const completeExits = metrics.totalExits - metrics.partialExits;
		metrics.stopHitRate = metrics.stopHits / completeExits;
		metrics.targetHitRate = metrics.targetHits / completeExits;
	}

	if (realizedRRs.length > 0) {
		metrics.avgRealizedRR = realizedRRs.reduce((a, b) => a + b, 0) / realizedRRs.length;
	}

	// Calculate per-coin rates
	for (const coin in metrics.byCoin) {
		const coinMetrics = metrics.byCoin[coin];
		const completeExits = coinMetrics.exits - coinMetrics.partialExits;
		if (completeExits > 0) {
			coinMetrics.stopHitRate = coinMetrics.stopHits / completeExits;
			coinMetrics.targetHitRate = coinMetrics.targetHits / completeExits;
		}
	}

	// Output results
	console.log("=".repeat(80));
	console.log("STOP-LOSS & TAKE-PROFIT HIT ANALYSIS");
	console.log("=".repeat(80));
	console.log(`\nTotal Exits: ${metrics.totalExits}`);
	console.log(`  Complete Exits: ${metrics.totalExits - metrics.partialExits}`);
	console.log(`  Partial Exits: ${metrics.partialExits}`);
	console.log(`\nStop Hits: ${metrics.stopHits}`);
	console.log(`Target Hits: ${metrics.targetHits}`);
	console.log(`Stop Hit Rate: ${(metrics.stopHitRate * 100).toFixed(2)}%`);
	console.log(`Target Hit Rate: ${(metrics.targetHitRate * 100).toFixed(2)}%`);
	console.log(`\nAverage Realized R:R: ${metrics.avgRealizedRR.toFixed(2)}`);

	console.log(`\nMetrics by Coin:`);
	for (const coin of Object.keys(metrics.byCoin).sort()) {
		const coinMetrics = metrics.byCoin[coin];
		const completeExits = coinMetrics.exits - coinMetrics.partialExits;
		if (completeExits > 0) {
			console.log(`  ${coin}:`);
			console.log(`    Total Exits: ${coinMetrics.exits} (${completeExits} complete)`);
			console.log(`    Stop Hits: ${coinMetrics.stopHits} (${(coinMetrics.stopHitRate * 100).toFixed(2)}%)`);
			console.log(`    Target Hits: ${coinMetrics.targetHits} (${(coinMetrics.targetHitRate * 100).toFixed(2)}%)`);
		}
	}

	console.log("\n" + "=".repeat(80));
	console.log(JSON.stringify(metrics, null, 2));
}

main().catch((error) => {
	console.error(error);
	process.exitCode = 1;
});
