import { v } from "convex/values";
import { query } from "../_generated/server";

interface StrategySnapshot {
	signal: "BUY" | "SELL" | "HOLD";
	stopPrice: number | null;
	targetPrice: number | null;
	riskRewardRatio: number | null;
	lastPrice: number | null;
	[s: string]: unknown;
}

function parseFilters(filtersStr?: string): StrategySnapshot | null {
	if (!filtersStr) return null;
	try {
		return JSON.parse(filtersStr) as StrategySnapshot;
	} catch {
		return null;
	}
}

function calculateNotional(size: number, price: number): number {
	return size * price;
}

export const getTradeMetrics = query({
	args: {
		sinceTs: v.optional(v.number()),
		coin: v.optional(v.string()),
	},
	returns: v.object({
		totalTrades: v.number(),
		totalBuys: v.number(),
		totalSells: v.number(),
		wins: v.number(),
		losses: v.number(),
		breakeven: v.number(),
		winRate: v.number(),
		totalRealizedPnl: v.number(),
		avgPnl: v.number(),
		avgWin: v.number(),
		avgLoss: v.number(),
		byCoin: v.record(
			v.string(),
			v.object({
				trades: v.number(),
				wins: v.number(),
				losses: v.number(),
				winRate: v.number(),
				realizedPnl: v.number(),
				avgPnl: v.number(),
			}),
		),
		byCadence: v.record(
			v.string(),
			v.object({
				trades: v.number(),
				wins: v.number(),
				losses: v.number(),
				winRate: v.number(),
				realizedPnl: v.number(),
			}),
		),
		notionalDistribution: v.object({
			min: v.number(),
			max: v.number(),
			avg: v.number(),
			median: v.number(),
			p25: v.number(),
			p75: v.number(),
		}),
	}),
	handler: async (ctx, args) => {
		// Get current session - only analyze trades from active session
		const botState = await ctx.db.query("botControl").first();
		const sessionId = botState?.isRunning ? botState.sessionId : null;
		
		if (!sessionId) {
			// No active session - return empty metrics
			return {
				totalTrades: 0,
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
					min: 0,
					max: 0,
					avg: 0,
					median: 0,
					p25: 0,
					p75: 0,
				},
			};
		}
		
		const sinceTs = args.sinceTs ?? 0;
		const coin = args.coin;

		// Query trades - filter by sessionId
		let allTrades = [];
		if (coin) {
			const trades = await ctx.db
				.query("trades")
				.withIndex("by_coin_ts", (q) => q.eq("coin", coin))
				.collect();
			allTrades = trades.filter(t => t.sessionId === sessionId && t.ts >= sinceTs);
		} else {
			const trades = await ctx.db
				.query("trades")
				.withIndex("by_session", (q) => q.eq("sessionId", sessionId))
				.collect();
			allTrades = trades.filter(t => t.ts >= sinceTs);
		}

		// Reverse to get most recent first, then sort chronologically
		allTrades.sort((a, b) => a.ts - b.ts);

		const metrics = {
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
			byCoin: {} as Record<
				string,
				{
					trades: number;
					wins: number;
					losses: number;
					winRate: number;
					realizedPnl: number;
					avgPnl: number;
				}
			>,
			byCadence: {} as Record<
				string,
				{
					trades: number;
					wins: number;
					losses: number;
					winRate: number;
					realizedPnl: number;
				}
			>,
			notionalDistribution: {
				min: Number.POSITIVE_INFINITY,
				max: 0,
				avg: 0,
				median: 0,
				p25: 0,
				p75: 0,
			},
		};

		const notionalValues: number[] = [];

		for (const trade of allTrades) {
			if (trade.side === "buy") {
				metrics.totalBuys++;
			} else {
				metrics.totalSells++;
			}

			// Track notional values
			const notional = calculateNotional(trade.size, trade.fillPrice);
			notionalValues.push(notional);
			metrics.notionalDistribution.min = Math.min(
				metrics.notionalDistribution.min,
				notional,
			);
			metrics.notionalDistribution.max = Math.max(
				metrics.notionalDistribution.max,
				notional,
			);

			// Analyze P&L for closed positions (sells with realizedPnl)
			if (trade.side === "sell" && trade.realizedPnl !== undefined) {
				const pnl = trade.realizedPnl;
				metrics.totalRealizedPnl += pnl;

				if (pnl > 0) {
					metrics.wins++;
				} else if (pnl < 0) {
					metrics.losses++;
				} else {
					metrics.breakeven++;
				}

				// Track by coin
				const coinBucket = metrics.byCoin[trade.coin] ??= {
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
				const cadenceBucket = metrics.byCadence[cadence] ??= {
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
		}

		// Calculate averages
		if (metrics.wins + metrics.losses > 0) {
			metrics.winRate = metrics.wins / (metrics.wins + metrics.losses);
		}

		const wins = allTrades
			.filter((t) => t.side === "sell" && t.realizedPnl !== undefined && t.realizedPnl > 0)
			.map((t) => t.realizedPnl!);
		if (wins.length > 0) {
			metrics.avgWin = wins.reduce((a, b) => a + b, 0) / wins.length;
		}

		const losses = allTrades
			.filter((t) => t.side === "sell" && t.realizedPnl !== undefined && t.realizedPnl < 0)
			.map((t) => t.realizedPnl!);
		if (losses.length > 0) {
			metrics.avgLoss = losses.reduce((a, b) => a + b, 0) / losses.length;
		}

		if (metrics.wins + metrics.losses > 0) {
			metrics.avgPnl = metrics.totalRealizedPnl / (metrics.wins + metrics.losses);
		}

		// Calculate notional statistics
		if (notionalValues.length > 0) {
			const sorted = [...notionalValues].sort((a, b) => a - b);
			metrics.notionalDistribution.avg = sorted.reduce((a, b) => a + b, 0) / sorted.length;
			metrics.notionalDistribution.median = sorted[Math.floor(sorted.length / 2)] ?? 0;
			metrics.notionalDistribution.p25 = sorted[Math.floor(sorted.length * 0.25)] ?? 0;
			metrics.notionalDistribution.p75 = sorted[Math.floor(sorted.length * 0.75)] ?? 0;
		} else {
			metrics.notionalDistribution.min = 0;
		}

		// Calculate per-coin win rates
		for (const coin in metrics.byCoin) {
			const bucket = metrics.byCoin[coin];
			if (bucket.wins + bucket.losses > 0) {
				bucket.winRate = bucket.wins / (bucket.wins + bucket.losses);
			}
			if (bucket.trades > 0) {
				bucket.avgPnl = bucket.realizedPnl / bucket.trades;
			}
		}

		// Calculate per-cadence win rates
		for (const cadence in metrics.byCadence) {
			const bucket = metrics.byCadence[cadence];
			if (bucket.wins + bucket.losses > 0) {
				bucket.winRate = bucket.wins / (bucket.wins + bucket.losses);
			}
		}

		return metrics;
	},
});
