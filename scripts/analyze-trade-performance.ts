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

interface TradeAnalysis {
	totalTrades: number;
	totalBuys: number;
	totalSells: number;
	wins: number;
	losses: number;
	breakeven: number;
	winRate: number;
	totalRealizedPnl: number;
	avgPnl: number;
	avgWin: number;
	avgLoss: number;
	byCoin: Record<
		string,
		{
			trades: number;
			wins: number;
			losses: number;
			winRate: number;
			realizedPnl: number;
			avgPnl: number;
		}
	>;
	byCadence: Record<
		string,
		{
			trades: number;
			wins: number;
			losses: number;
			winRate: number;
			realizedPnl: number;
		}
	>;
	notionalDistribution: {
		min: number;
		max: number;
		avg: number;
		median: number;
		p25: number;
		p75: number;
	};
	holdTimes: {
		avg: number;
		median: number;
		min: number;
		max: number;
	};
}

function parseFilters(filtersStr?: string): StrategySnapshot | null {
	if (!filtersStr) return null;
	try {
		return JSON.parse(filtersStr) as StrategySnapshot;
	} catch {
		return null;
	}
}

function calculateNotional(trade: Trade): number {
	return trade.size * trade.fillPrice;
}

async function main() {
	loadEnv({ path: ".env.local", override: false });
	const url = process.env.CONVEX_URL;
	if (!url) {
		throw new Error("CONVEX_URL must be defined");
	}

	const client = new ConvexHttpClient(url);
	
	// Fetch all trades (using pagination to get all)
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

	console.log(`Analyzing ${allTrades.length} trades...\n`);

	const analysis: TradeAnalysis = {
		totalTrades: allTrades.length,
		totalBuys: 0,
		totalSells: 0,
		wins: 0,
		losses: 0,
		breakeven: 0,
		winRate: 0,
		totalRealizedPnl: 0,
		avgPnl: 0,
		avgWin: 0,
		avgLoss: 0,
		byCoin: {},
		byCadence: {},
		notionalDistribution: {
			min: Infinity,
			max: 0,
			avg: 0,
			median: 0,
			p25: 0,
			p75: 0,
		},
		holdTimes: {
			avg: 0,
			median: 0,
			min: Infinity,
			max: 0,
		},
	};

	// Track buy/sell pairs for hold time calculation
	const buyTrades: Map<string, Trade[]> = new Map();
	const sellTrades: Map<string, Trade[]> = new Map();
	const notionalValues: number[] = [];
	const holdTimes: number[] = [];

	// Analyze each trade
	for (const trade of allTrades) {
		// Count buys/sells
		if (trade.side === "buy") {
			analysis.totalBuys++;
			if (!buyTrades.has(trade.coin)) {
				buyTrades.set(trade.coin, []);
			}
			buyTrades.get(trade.coin)!.push(trade);
		} else {
			analysis.totalSells++;
			if (!sellTrades.has(trade.coin)) {
				sellTrades.set(trade.coin, []);
			}
			sellTrades.get(trade.coin)!.push(trade);
		}

		// Analyze P&L for closed positions (sells with realizedPnl)
		if (trade.side === "sell" && trade.realizedPnl !== undefined) {
			const pnl = trade.realizedPnl;
			analysis.totalRealizedPnl += pnl;

			if (pnl > 0) {
				analysis.wins++;
			} else if (pnl < 0) {
				analysis.losses++;
			} else {
				analysis.breakeven++;
			}

			// Track by coin
			const coinBucket = analysis.byCoin[trade.coin] ??= {
				trades: 0,
				wins: 0,
				losses: 0,
				winRate: 0,
				realizedPnl: 0,
				avgPnl: 0,
			};
			coinBucket.trades++;
			coinBucket.realizedPnl += pnl;
			if (pnl > 0) coinBucket.wins++;
			if (pnl < 0) coinBucket.losses++;

			// Track by cadence
			const cadence = trade.cadence ?? "unknown";
			const cadenceBucket = analysis.byCadence[cadence] ??= {
				trades: 0,
				wins: 0,
				losses: 0,
				winRate: 0,
				realizedPnl: 0,
			};
			cadenceBucket.trades++;
			cadenceBucket.realizedPnl += pnl;
			if (pnl > 0) cadenceBucket.wins++;
			if (pnl < 0) cadenceBucket.losses++;
		}

		// Track notional values
		const notional = calculateNotional(trade);
		notionalValues.push(notional);
		analysis.notionalDistribution.min = Math.min(analysis.notionalDistribution.min, notional);
		analysis.notionalDistribution.max = Math.max(analysis.notionalDistribution.max, notional);
	}

	// Calculate hold times (time between buy and corresponding sell)
	for (const [coin, buys] of buyTrades.entries()) {
		const sells = sellTrades.get(coin) ?? [];
		// Match buys to sells chronologically
		const sortedBuys = [...buys].sort((a, b) => a.ts - b.ts);
		const sortedSells = [...sells].sort((a, b) => a.ts - b.ts);

		let sellIdx = 0;
		for (const buy of sortedBuys) {
			// Find the next sell after this buy
			while (sellIdx < sortedSells.length && sortedSells[sellIdx].ts < buy.ts) {
				sellIdx++;
			}
			if (sellIdx < sortedSells.length) {
				const sell = sortedSells[sellIdx];
				const holdTime = sell.ts - buy.ts;
				if (holdTime > 0 && holdTime < 86400000 * 30) {
					// Sanity check: hold time less than 30 days
					holdTimes.push(holdTime);
					sellIdx++;
				}
			}
		}
	}

	// Calculate averages
	if (analysis.wins + analysis.losses > 0) {
		analysis.winRate = analysis.wins / (analysis.wins + analysis.losses);
	}

	if (analysis.wins > 0) {
		const wins = allTrades
			.filter((t) => t.side === "sell" && t.realizedPnl !== undefined && t.realizedPnl > 0)
			.map((t) => t.realizedPnl!);
		analysis.avgWin = wins.reduce((a, b) => a + b, 0) / wins.length;
	}

	if (analysis.losses > 0) {
		const losses = allTrades
			.filter((t) => t.side === "sell" && t.realizedPnl !== undefined && t.realizedPnl < 0)
			.map((t) => t.realizedPnl!);
		analysis.avgLoss = losses.reduce((a, b) => a + b, 0) / losses.length;
	}

	if (analysis.wins + analysis.losses > 0) {
		analysis.avgPnl = analysis.totalRealizedPnl / (analysis.wins + analysis.losses);
	}

	// Calculate notional statistics
	if (notionalValues.length > 0) {
		const sorted = [...notionalValues].sort((a, b) => a - b);
		analysis.notionalDistribution.avg = sorted.reduce((a, b) => a + b, 0) / sorted.length;
		analysis.notionalDistribution.median = sorted[Math.floor(sorted.length / 2)] ?? 0;
		analysis.notionalDistribution.p25 = sorted[Math.floor(sorted.length * 0.25)] ?? 0;
		analysis.notionalDistribution.p75 = sorted[Math.floor(sorted.length * 0.75)] ?? 0;
	}

	// Calculate hold time statistics
	if (holdTimes.length > 0) {
		const sorted = [...holdTimes].sort((a, b) => a - b);
		analysis.holdTimes.avg = sorted.reduce((a, b) => a + b, 0) / sorted.length;
		analysis.holdTimes.median = sorted[Math.floor(sorted.length / 2)] ?? 0;
		analysis.holdTimes.min = Math.min(...sorted);
		analysis.holdTimes.max = Math.max(...sorted);
	}

	// Calculate per-coin win rates
	for (const coin in analysis.byCoin) {
		const bucket = analysis.byCoin[coin];
		if (bucket.wins + bucket.losses > 0) {
			bucket.winRate = bucket.wins / (bucket.wins + bucket.losses);
		}
		if (bucket.trades > 0) {
			bucket.avgPnl = bucket.realizedPnl / bucket.trades;
		}
	}

	// Calculate per-cadence win rates
	for (const cadence in analysis.byCadence) {
		const bucket = analysis.byCadence[cadence];
		if (bucket.wins + bucket.losses > 0) {
			bucket.winRate = bucket.wins / (bucket.wins + bucket.losses);
		}
	}

	// Format output
	console.log("=".repeat(80));
	console.log("TRADE PERFORMANCE ANALYSIS");
	console.log("=".repeat(80));
	console.log(`\nTotal Trades: ${analysis.totalTrades}`);
	console.log(`  Buys: ${analysis.totalBuys}`);
	console.log(`  Sells: ${analysis.totalSells}`);
	console.log(`  Closed Positions: ${analysis.wins + analysis.losses + analysis.breakeven}`);
	console.log(`  Open Positions: ${analysis.totalBuys - analysis.totalSells}`);

	console.log(`\nP&L Summary:`);
	console.log(`  Wins: ${analysis.wins}`);
	console.log(`  Losses: ${analysis.losses}`);
	console.log(`  Breakeven: ${analysis.breakeven}`);
	console.log(`  Win Rate: ${(analysis.winRate * 100).toFixed(2)}%`);
	console.log(`  Total Realized P&L: $${analysis.totalRealizedPnl.toFixed(2)}`);
	console.log(`  Average P&L: $${analysis.avgPnl.toFixed(2)}`);
	console.log(`  Average Win: $${analysis.avgWin.toFixed(2)}`);
	console.log(`  Average Loss: $${analysis.avgLoss.toFixed(2)}`);

	console.log(`\nNotional Value Distribution:`);
	console.log(`  Min: $${analysis.notionalDistribution.min.toFixed(2)}`);
	console.log(`  25th percentile: $${analysis.notionalDistribution.p25.toFixed(2)}`);
	console.log(`  Median: $${analysis.notionalDistribution.median.toFixed(2)}`);
	console.log(`  75th percentile: $${analysis.notionalDistribution.p75.toFixed(2)}`);
	console.log(`  Max: $${analysis.notionalDistribution.max.toFixed(2)}`);
	console.log(`  Average: $${analysis.notionalDistribution.avg.toFixed(2)}`);

	console.log(`\nHold Time Statistics:`);
	if (holdTimes.length > 0) {
		console.log(`  Average: ${(analysis.holdTimes.avg / 1000 / 60).toFixed(2)} minutes`);
		console.log(`  Median: ${(analysis.holdTimes.median / 1000 / 60).toFixed(2)} minutes`);
		console.log(`  Min: ${(analysis.holdTimes.min / 1000 / 60).toFixed(2)} minutes`);
		console.log(`  Max: ${(analysis.holdTimes.max / 1000 / 60).toFixed(2)} minutes`);
	} else {
		console.log(`  No complete buy/sell pairs found`);
	}

	console.log(`\nPerformance by Coin:`);
	for (const coin of Object.keys(analysis.byCoin).sort()) {
		const bucket = analysis.byCoin[coin];
		console.log(`  ${coin}:`);
		console.log(`    Trades: ${bucket.trades}`);
		console.log(`    Win Rate: ${(bucket.winRate * 100).toFixed(2)}%`);
		console.log(`    P&L: $${bucket.realizedPnl.toFixed(2)}`);
		console.log(`    Avg P&L: $${bucket.avgPnl.toFixed(2)}`);
	}

	console.log(`\nPerformance by Cadence:`);
	for (const cadence of Object.keys(analysis.byCadence).sort()) {
		const bucket = analysis.byCadence[cadence];
		console.log(`  ${cadence}:`);
		console.log(`    Trades: ${bucket.trades}`);
		console.log(`    Win Rate: ${(bucket.winRate * 100).toFixed(2)}%`);
		console.log(`    P&L: $${bucket.realizedPnl.toFixed(2)}`);
	}

	console.log("\n" + "=".repeat(80));
	console.log(JSON.stringify(analysis, null, 2));
}

main().catch((error) => {
	console.error(error);
	process.exitCode = 1;
});
