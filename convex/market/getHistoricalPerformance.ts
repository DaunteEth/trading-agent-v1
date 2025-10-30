import { v } from "convex/values";
import { query } from "../_generated/server";

export const getHistoricalPerformance = query({
	args: {
		coin: v.optional(v.string()),
		lookbackHours: v.optional(v.number()),
		minTrades: v.optional(v.number()),
	},
	returns: v.object({
		coin: v.optional(v.string()),
		lookbackHours: v.number(),
		totalTrades: v.number(),
		wins: v.number(),
		losses: v.number(),
		winRate: v.number(),
		realizedPnl: v.number(),
		avgTradePnl: v.number(),
		avgVolatility: v.number(),
		avgLatencyMs: v.number(),
		byCoin: v.optional(
			v.record(
				v.string(),
				v.object({
					trades: v.number(),
					wins: v.number(),
					losses: v.number(),
					winRate: v.number(),
					pnl: v.number(),
					avgVolatility: v.number(),
				}),
			),
		),
	}),
	handler: async (ctx, args) => {
		const lookbackHours = args.lookbackHours ?? 24;
		const minTrades = args.minTrades ?? 1;
		const since = Date.now() - lookbackHours * 60 * 60 * 1000;
		const coin = args.coin;

		// Fetch trades using pagination
		const tradesRaw: Array<{
			coin: string;
			side: string;
			realizedPnl?: number;
			latencyMs: number;
			filters?: string;
		}> = [];
		let cursor: string | null = null;
		let isDone = false;

		while (!isDone) {
			const queryBuilder = coin
				? ctx.db
						.query("trades")
						.withIndex("by_coin_ts", (q) => q.eq("coin", coin))
				: ctx.db.query("trades").withIndex("by_ts");

			const result = await queryBuilder
				.filter((q) => q.gte(q.field("ts"), since))
				.order("desc")
				.paginate({ numItems: 200, cursor: cursor ?? null });

			tradesRaw.push(...result.page);
			cursor = result.continueCursor ?? null;
			isDone = result.isDone;
		}

		if (tradesRaw.length < minTrades) {
			return {
				coin,
				lookbackHours,
				totalTrades: tradesRaw.length,
				wins: 0,
				losses: 0,
				winRate: 0,
				realizedPnl: 0,
				avgTradePnl: 0,
				avgVolatility: 0,
				avgLatencyMs: 0,
				byCoin: undefined,
			};
		}

		let wins = 0;
		let losses = 0;
		let pnl = 0;
		let latencySum = 0;
		let volSum = 0;
		let volCount = 0;

		const byCoin = new Map<
			string,
			{
				trades: number;
				wins: number;
				losses: number;
				pnl: number;
				volSum: number;
			}
		>();

		for (const trade of tradesRaw) {
			const realized = trade.realizedPnl ?? 0;
			pnl += realized;
			latencySum += trade.latencyMs ?? 0;

			if (realized > 0) {
				wins++;
			} else if (realized < 0) {
				losses++;
			}

			// Parse volatility from filters
			if (trade.filters) {
				try {
					const parsed = JSON.parse(trade.filters);
					if (typeof parsed?.volatility === "number") {
						volSum += parsed.volatility;
						volCount++;
					}
				} catch {
					// Ignore parse errors
				}
			}

			// Aggregate by coin
			if (!coin) {
				const coinStats =
					byCoin.get(trade.coin) ??
					byCoin
						.set(trade.coin, {
							trades: 0,
							wins: 0,
							losses: 0,
							pnl: 0,
							volSum: 0,
						})
						.get(trade.coin)!;

				coinStats.trades++;
				coinStats.pnl += realized;
				if (realized > 0) {
					coinStats.wins++;
				} else if (realized < 0) {
					coinStats.losses++;
				}

				if (trade.filters) {
					try {
						const parsed = JSON.parse(trade.filters);
						if (typeof parsed?.volatility === "number") {
							coinStats.volSum += parsed.volatility;
						}
					} catch {
						// Ignore parse errors
					}
				}
			}
		}

		const totalTrades = tradesRaw.length;
		const winRate = totalTrades > 0 ? wins / totalTrades : 0;
		const avgTradePnl = totalTrades > 0 ? pnl / totalTrades : 0;
		const avgVolatility = volCount > 0 ? volSum / volCount : 0;
		const avgLatencyMs = totalTrades > 0 ? latencySum / totalTrades : 0;

		const byCoinRecord: Record<
			string,
			{
				trades: number;
				wins: number;
				losses: number;
				winRate: number;
				pnl: number;
				avgVolatility: number;
			}
		> = {};

		if (!coin) {
			for (const [c, stats] of byCoin) {
				byCoinRecord[c] = {
					trades: stats.trades,
					wins: stats.wins,
					losses: stats.losses,
					winRate: stats.trades > 0 ? stats.wins / stats.trades : 0,
					pnl: stats.pnl,
					avgVolatility: stats.trades > 0 ? stats.volSum / stats.trades : 0,
				};
			}
		}

		return {
			coin,
			lookbackHours,
			totalTrades,
			wins,
			losses,
			winRate,
			realizedPnl: pnl,
			avgTradePnl,
			avgVolatility,
			avgLatencyMs,
			byCoin: Object.keys(byCoinRecord).length > 0 ? byCoinRecord : undefined,
		};
	},
});

