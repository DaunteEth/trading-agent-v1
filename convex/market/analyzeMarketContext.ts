import { v } from "convex/values";
import { action, query } from "../_generated/server";
import { api } from "../_generated/api";

// Query helper to fetch trades for a single coin with pagination
// This allows actions to perform multiple paginated queries by calling this helper
export const getCoinTrades = query({
	args: {
		coin: v.string(),
		since: v.number(),
		cursor: v.optional(v.string()),
	},
	returns: v.object({
		trades: v.array(
			v.object({
				price: v.number(),
				ts: v.number(),
			}),
		),
		continueCursor: v.optional(v.string()),
		isDone: v.boolean(),
	}),
	handler: async (ctx, args) => {
		const result = await ctx.db
			.query("trades")
			.withIndex("by_coin_ts", (q) => q.eq("coin", args.coin))
			.filter((q) => q.gte(q.field("ts"), args.since))
			.order("asc")
			.paginate({ numItems: 500, cursor: args.cursor ?? null });

		return {
			trades: result.page.map((trade) => ({
				price: trade.fillPrice,
				ts: trade.ts,
			})),
			continueCursor: result.continueCursor ?? null,
			isDone: result.isDone,
		};
	},
});

export const analyzeMarketContext = action({
	args: {
		coins: v.array(v.string()),
		historyWindowMs: v.optional(v.number()),
	},
	returns: v.object({
		timestamp: v.number(),
		coins: v.array(v.string()),
		priceHistory: v.record(
			v.string(),
			v.object({
				prices: v.array(v.number()),
				timestamps: v.array(v.number()),
				sampleCount: v.number(),
				durationSec: v.number(),
			}),
		),
		correlations: v.optional(
			v.record(
				v.string(),
				v.record(v.string(), v.number()),
			),
		),
		regime: v.object({
			volatilityLevel: v.union(
				v.literal("low"),
				v.literal("medium"),
				v.literal("high"),
			),
			trending: v.boolean(),
			avgVolatility: v.number(),
		}),
		volatilityClusters: v.array(
			v.object({
				coin: v.string(),
				level: v.union(
					v.literal("low"),
					v.literal("medium"),
					v.literal("high"),
				),
				value: v.number(),
			}),
		),
	}),
	handler: async (ctx, args) => {
		const historyWindowMs = args.historyWindowMs ?? 300_000; // Default 5 minutes
		const since = Date.now() - historyWindowMs;

		// Fetch recent trades for all coins
		// Actions can perform multiple paginated queries by calling internal queries
		const priceHistory: Record<
			string,
			{ prices: number[]; timestamps: number[] }
		> = {};

		for (const coin of args.coins) {
			const trades: Array<{ price: number; ts: number }> = [];
			let cursor: string | null = null;
			let isDone = false;

			// Call query multiple times to paginate through all results
			while (!isDone) {
				const result: {
					trades: Array<{ price: number; ts: number }>;
					continueCursor: string | null;
					isDone: boolean;
				} = await ctx.runQuery(
					api.market.analyzeMarketContext.getCoinTrades,
					{
						coin,
						since,
						cursor: cursor ?? undefined,
					},
				);

				trades.push(...result.trades);
				cursor = result.continueCursor ?? null;
				isDone = result.isDone;
			}

			// Sort by timestamp and extract prices
			trades.sort((a, b) => a.ts - b.ts);
			priceHistory[coin] = {
				prices: trades.map((t) => t.price),
				timestamps: trades.map((t) => t.ts),
			};
		}

		// Calculate correlations between coins
		const correlations: Record<string, Record<string, number>> = {};
		const coinPairs = args.coins.flatMap((coin1, i) =>
			args.coins.slice(i + 1).map((coin2) => [coin1, coin2] as const),
		);

		for (const [coin1, coin2] of coinPairs) {
			const prices1 = priceHistory[coin1]?.prices ?? [];
			const prices2 = priceHistory[coin2]?.prices ?? [];

			if (prices1.length > 10 && prices2.length > 10) {
				// Calculate correlation using overlapping timestamps
				const minLen = Math.min(prices1.length, prices2.length);
				const p1 = prices1.slice(-minLen);
				const p2 = prices2.slice(-minLen);

				// Calculate returns
				const returns1: number[] = [];
				const returns2: number[] = [];

				for (let i = 1; i < p1.length; i++) {
					if (p1[i - 1] > 0 && p2[i - 1] > 0) {
						returns1.push((p1[i] - p1[i - 1]) / p1[i - 1]);
						returns2.push((p2[i] - p2[i - 1]) / p2[i - 1]);
					}
				}

				if (returns1.length > 1) {
					const mean1 =
						returns1.reduce((a, b) => a + b, 0) / returns1.length;
					const mean2 =
						returns2.reduce((a, b) => a + b, 0) / returns2.length;

					let covariance = 0;
					let var1 = 0;
					let var2 = 0;

					for (let i = 0; i < returns1.length; i++) {
						const diff1 = returns1[i] - mean1;
						const diff2 = returns2[i] - mean2;
						covariance += diff1 * diff2;
						var1 += diff1 * diff1;
						var2 += diff2 * diff2;
					}

					const denom = Math.sqrt(var1 * var2);
					const correlation = denom > 0 ? covariance / denom : 0;

					if (!correlations[coin1]) {
						correlations[coin1] = {};
					}
					if (!correlations[coin2]) {
						correlations[coin2] = {};
					}
					correlations[coin1][coin2] = correlation;
					correlations[coin2][coin1] = correlation;
				}
			}
		}

		// Calculate volatility for each coin
		const volatilityClusters: Array<{
			coin: string;
			level: "low" | "medium" | "high";
			value: number;
		}> = [];
		let totalVolatility = 0;
		let volCount = 0;

		for (const coin of args.coins) {
			const prices = priceHistory[coin]?.prices ?? [];
			if (prices.length < 2) continue;

			// Calculate realized volatility
			const returns: number[] = [];
			for (let i = 1; i < prices.length; i++) {
				if (prices[i - 1] > 0) {
					returns.push(Math.log(prices[i] / prices[i - 1]));
				}
			}

			if (returns.length < 2) continue;

			const mean = returns.reduce((a, b) => a + b, 0) / returns.length;
			const variance =
				returns.reduce((acc, r) => acc + Math.pow(r - mean, 2), 0) /
				(returns.length - 1);
			const volatility = Math.sqrt(variance);

			totalVolatility += volatility;
			volCount++;

			let level: "low" | "medium" | "high";
			if (volatility < 0.0003) {
				level = "low";
			} else if (volatility < 0.0006) {
				level = "medium";
			} else {
				level = "high";
			}

			volatilityClusters.push({ coin, level, value: volatility });
		}

		const avgVolatility = volCount > 0 ? totalVolatility / volCount : 0;
		const volatilityLevel: "low" | "medium" | "high" =
			avgVolatility < 0.0003
				? "low"
				: avgVolatility < 0.0006
					? "medium"
					: "high";

		// Detect trending vs ranging
		let trendingCount = 0;
		for (const coin of args.coins) {
			const prices = priceHistory[coin]?.prices ?? [];
			if (prices.length < 20) continue;

			const recent = prices.slice(-20);
			const first = recent[0];
			const last = recent[recent.length - 1];
			const change = Math.abs((last - first) / first);

			// If price moved more than 0.1% in recent window, consider it trending
			if (change > 0.001) {
				trendingCount++;
			}
		}

		const trending = trendingCount >= args.coins.length / 2;

		// Format price history response
		const formattedHistory: Record<
			string,
			{ prices: number[]; timestamps: number[]; sampleCount: number; durationSec: number }
		> = {};

		for (const [coin, data] of Object.entries(priceHistory)) {
			const timestamps = data.timestamps;
			const durationSec =
				timestamps.length > 1
					? (timestamps[timestamps.length - 1] - timestamps[0]) / 1000
					: 0;

			formattedHistory[coin] = {
				prices: data.prices,
				timestamps,
				sampleCount: data.prices.length,
				durationSec,
			};
		}

		return {
			timestamp: Date.now(),
			coins: args.coins,
			priceHistory: formattedHistory,
			correlations: Object.keys(correlations).length > 0 ? correlations : undefined,
			regime: {
				volatilityLevel,
				trending,
				avgVolatility,
			},
			volatilityClusters,
		};
	},
});
