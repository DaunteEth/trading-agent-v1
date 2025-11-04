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

// NEW: Helper to get stop/target from trade record
function getStopTarget(trade: any): { stop: number | null; target: number | null } {
	// Prefer explicit fields (new schema)
	if (trade.stopPrice !== undefined || trade.targetPrice !== undefined) {
		return {
			stop: trade.stopPrice ?? null,
			target: trade.targetPrice ?? null,
		};
	}
	
	// Fallback to filters field (legacy)
	const filters = parseFilters(trade.filters);
	return {
		stop: filters?.stopPrice ?? null,
		target: filters?.targetPrice ?? null,
	};
}

function isStopHit(
	sellPrice: number,
	buyTrade: any,
): boolean {
	const { stop } = getStopTarget(buyTrade);
	if (!stop) return false;
	
	// Stop hit if sell price is at or below stop price
	// Use a small tolerance (0.5%) to account for slippage
	const tolerance = stop * 0.005;
	return sellPrice <= stop + tolerance;
}

function isTargetHit(
	sellPrice: number,
	buyTrade: any,
): boolean {
	const { target } = getStopTarget(buyTrade);
	if (!target) return false;
	
	// Target hit if sell price is at or above target price
	// Use a small tolerance (0.5%) to account for slippage
	const tolerance = target * 0.005;
	return sellPrice >= target - tolerance;
}

function calculateRealizedRR(
	sellPrice: number,
	buyTrade: any,
): number | null {
	const { stop, target } = getStopTarget(buyTrade);
	if (!stop || !target) return null;
	
	// Use entryPrice if available, otherwise fillPrice
	const entryPrice = buyTrade.entryPrice ?? buyTrade.fillPrice;
	const exitPrice = sellPrice;
	const stopPrice = stop;
	const targetPrice = target;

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

export const getStopTargetMetrics = query({
	args: {
		sinceTs: v.optional(v.number()),
		coin: v.optional(v.string()),
	},
	returns: v.object({
		totalExits: v.number(),
		stopHits: v.number(),
		targetHits: v.number(),
		partialExits: v.number(),
		stopHitRate: v.number(),
		targetHitRate: v.number(),
		avgRealizedRR: v.number(),
		byCoin: v.record(
			v.string(),
			v.object({
				exits: v.number(),
				stopHits: v.number(),
				targetHits: v.number(),
				partialExits: v.number(),
				stopHitRate: v.number(),
				targetHitRate: v.number(),
			}),
		),
	}),
	handler: async (ctx, args) => {
		// Get current session - only analyze trades from active session
		const botState = await ctx.db.query("botControl").first();
		const sessionId = botState?.isRunning ? botState.sessionId : null;
		
		if (!sessionId) {
			// No active session - return empty metrics
			return {
				totalExits: 0,
				stopHits: 0,
				targetHits: 0,
				partialExits: 0,
				stopHitRate: 0,
				targetHitRate: 0,
				avgRealizedRR: 0,
				byCoin: {},
			};
		}
		
		const sinceTs = args.sinceTs ?? 0;
		const coin = args.coin;

		// Query trades filtered by sessionId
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

		// Sort chronologically
		allTrades.sort((a, b) => a.ts - b.ts);

		const metrics = {
			totalExits: 0,
			stopHits: 0,
			targetHits: 0,
			partialExits: 0,
			stopHitRate: 0,
			targetHitRate: 0,
			avgRealizedRR: 0,
			byCoin: {} as Record<
				string,
				{
					exits: number;
					stopHits: number;
					targetHits: number;
					partialExits: number;
					stopHitRate: number;
					targetHitRate: number;
				}
			>,
		};

		const realizedRRs: number[] = [];

		// Group trades by coin and match buys to sells
		const tradesByCoin: Map<string, typeof allTrades> = new Map();
		for (const trade of allTrades) {
			if (!tradesByCoin.has(trade.coin)) {
				tradesByCoin.set(trade.coin, []);
			}
			tradesByCoin.get(trade.coin)!.push(trade);
		}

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
			let buyTrade: typeof allTrades[0] | null = null;

			for (const trade of sortedTrades) {
				if (trade.side === "buy") {
					buyTrade = trade;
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

					// Check stop/target hits using new helper
					const stopHit = isStopHit(trade.fillPrice, buyTrade);
					const targetHit = isTargetHit(trade.fillPrice, buyTrade);

					if (stopHit) {
						metrics.stopHits++;
						coinMetrics.stopHits++;
					} else if (targetHit) {
						metrics.targetHits++;
						coinMetrics.targetHits++;
					}

					// Calculate realized R:R using new helper
					const realizedRR = calculateRealizedRR(
						trade.fillPrice,
						buyTrade,
					);
					if (realizedRR !== null) {
						realizedRRs.push(realizedRR);
					}

					// Reset buy trade after matching sell
					buyTrade = null;
				}
			}
		}

		// Calculate rates
		const completeExits = metrics.totalExits - metrics.partialExits;
		if (completeExits > 0) {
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

		return metrics;
	},
});
