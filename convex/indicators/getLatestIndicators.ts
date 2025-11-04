import { query } from "../_generated/server";

/**
 * Get latest indicators for all active pairs
 * Returns in-memory cached indicators from bot runtime
 */
export const getLatestIndicators = query({
	handler: async (ctx) => {
		// Get latest bot state for mark prices
		const latestState = await ctx.db
			.query("botState")
			.withIndex("by_ts")
			.order("desc")
			.first();

		if (!latestState) {
			return {};
		}

		// Get all active tickers
		const tickers = await ctx.db
			.query("tickers")
			.filter((q) => q.eq(q.field("active"), true))
			.collect();

		// NOTE: Indicators are computed in-memory by bot-core/market-data/state.ts
		// They're NOT persisted to Convex (for performance reasons)
		// This query returns placeholder structure for UI
		// Real indicators come from agent run rationales or could be added to agentRuns

		const indicators: Record<string, any> = {};

		// Get current session - only show indicators from active session
		const botState = await ctx.db.query("botControl").first();
		const sessionId = botState?.isRunning ? botState.sessionId : null;

		for (const ticker of tickers) {
			const coin = ticker.resolvedSymbol;
			
			// Get most recent agent run for this coin from current session
			let recentRun;
			if (sessionId) {
				recentRun = await ctx.db
					.query("agentRuns")
					.withIndex("by_session", (q) => q.eq("sessionId", sessionId))
					.filter((q) => q.eq(q.field("coin"), coin))
					.order("desc")
					.first();
			} else {
				// No active session - skip indicators
				continue;
			}

			if (recentRun) {
				try {
					// Parse snapshot to extract indicators
					const snapshot = JSON.parse(recentRun.snapshot);
					
					indicators[coin] = {
						ema20: snapshot.ema20 ?? null,
						ema50: snapshot.ema50 ?? null,
						macd: snapshot.macd ?? null,
						rsi14: snapshot.rsi14 ?? null,
						atr14: snapshot.atr14 ?? null,
						volume: snapshot.volume ?? null,
						avgVolume: snapshot.avgVolume ?? null,
						fundingRate: snapshot.fundingRate ?? null,
						timestamp: recentRun.timestamp,
					};
				} catch {
					// If parsing fails, return nulls
					indicators[coin] = {
						ema20: null,
						ema50: null,
						macd: null,
						rsi14: null,
						atr14: null,
						volume: null,
						avgVolume: null,
						fundingRate: null,
						timestamp: recentRun.timestamp,
					};
				}
			}
		}

		return indicators;
	},
});

