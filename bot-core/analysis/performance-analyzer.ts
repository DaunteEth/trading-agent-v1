import { api } from "../../convex/_generated/api";
import { getConvexClient } from "../lib/convex-client";

interface MarketBreakdown {
	trades: number;
	wins: number;
	losses: number;
	pnl: number;
	winRate: number;
	avgVolatility: number;
}

interface VolatilityBucketSummary {
	label: string;
	trades: number;
	pnl: number;
}

interface MetricSummary {
	trades: number;
	wins: number;
	losses: number;
	pnl: number;
	avgLatencyMs: number;
	utilization: number;
	openRisk: number;
	equity: number;
	balance: number;
	maxDrawdown: number;
	markets: Record<string, MarketBreakdown>;
	volatilityBuckets: VolatilityBucketSummary[];
}

const PERFORMANCE_HISTORY_LIMIT = 500;
const VOLATILITY_THRESHOLDS = [0.0003, 0.0006, 0.001];

export async function runPerformanceAnalysis(): Promise<MetricSummary> {
	const convex = getConvexClient();
	const result = await convex.query(
		api.trades.getRecentTrades.getRecentTrades,
		{ limit: PERFORMANCE_HISTORY_LIMIT },
	);
	const trades = result.trades;

	let wins = 0;
	let losses = 0;
	let pnl = 0;
	let latencySum = 0;

	const perMarket = new Map<
		string,
		{ trades: number; wins: number; losses: number; pnl: number; volSum: number }
	>();
	const volatilityBuckets = VOLATILITY_THRESHOLDS.map<VolatilityBucketSummary>(
		(threshold, index, arr) => ({
			label:
				index === 0
					? `< ${threshold.toFixed(4)}`
					: index === arr.length - 1
						? `>= ${threshold.toFixed(4)}`
						: `${arr[index - 1].toFixed(4)} - ${threshold.toFixed(4)}`,
			trades: 0,
			pnl: 0,
		}),
	);

	const sortedTrades = [...trades].sort((a, b) => a.ts - b.ts);
	let cumulative = 0;
	let peak = 0;
	let maxDrawdown = 0;

	for (const trade of sortedTrades) {
		const realized = trade.realizedPnl ?? 0;
		cumulative += realized;
		peak = Math.max(peak, cumulative);
		maxDrawdown = Math.min(maxDrawdown, cumulative - peak);
	}

	for (const trade of trades) {
		const realized = trade.realizedPnl ?? 0;
		if (realized > 0) {
			wins += 1;
		} else if (realized < 0) {
			losses += 1;
		}
		latencySum += trade.latencyMs ?? 0;
		pnl += realized;

		const marketStats =
			perMarket.get(trade.coin) ??
			perMarket
				.set(trade.coin, { trades: 0, wins: 0, losses: 0, pnl: 0, volSum: 0 })
				.get(trade.coin)!;

		marketStats.trades += 1;
		marketStats.pnl += realized;
		if (realized > 0) {
			marketStats.wins += 1;
		} else if (realized < 0) {
			marketStats.losses += 1;
		}

		let volatility = 0;
		if (trade.filters) {
			try {
				const parsed = JSON.parse(trade.filters);
				if (typeof parsed?.volatility === "number") {
					volatility = parsed.volatility;
				}
			} catch {
				volatility = 0;
			}
		}
		marketStats.volSum += volatility;

		const bucketIndex =
			VOLATILITY_THRESHOLDS.findIndex((threshold) => volatility < threshold) ??
			-1;
		const targetIndex =
			bucketIndex === -1 ? VOLATILITY_THRESHOLDS.length - 1 : bucketIndex;
		const bucket = volatilityBuckets[targetIndex];
		bucket.trades += 1;
		bucket.pnl += realized;
	}

	const latestState = await convex.query(
		api.botState.getLatest.getLatest,
		{},
	);
	const openRisk = latestState?.openRisk ?? 0;
	const equity = latestState?.equity ?? 0;
	const balance = latestState?.balance ?? 0;
	const utilization =
		equity > 0 ? Math.min(1, openRisk / equity) : 0;

	const markets: Record<string, MarketBreakdown> = {};
	for (const [coin, stats] of perMarket) {
		const winRate = stats.trades ? stats.wins / stats.trades : 0;
		markets[coin] = {
			trades: stats.trades,
			wins: stats.wins,
			losses: stats.losses,
			pnl: stats.pnl,
			winRate,
			avgVolatility: stats.trades ? stats.volSum / stats.trades : 0,
		};
	}

	return {
		trades: trades.length,
		wins,
		losses,
		pnl,
		avgLatencyMs: trades.length ? latencySum / trades.length : 0,
		utilization,
		openRisk,
		equity,
		balance,
		maxDrawdown: Math.abs(maxDrawdown),
		markets,
		volatilityBuckets,
	};
}
