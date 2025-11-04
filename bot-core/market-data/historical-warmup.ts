/**
 * Historical Data Warmup Module
 * 
 * Fetches recent historical candles from Hyperliquid REST API on startup
 * to ensure the bot has sufficient data to make trading decisions immediately.
 */

import { hyperliquidInfo, type HistoricalCandle } from "./hyperliquid-info";
import { marketState } from "./state";
import type { TradeEntry } from "./state";

/**
 * Map internal timeframe to Hyperliquid API interval format
 */
const TIMEFRAME_TO_INTERVAL: Record<string, string> = {
	'1min': '1m',
	'3min': '3m',
	'1hour': '1h',
	'4hour': '4h',
};

/**
 * Convert Hyperliquid candle to TradeEntry format
 * Creates synthetic trades from OHLCV data for backfilling
 */
function candleToTradeEntries(candle: HistoricalCandle, intervalMs: number): TradeEntry[] {
	const open = Number.parseFloat(candle.open);
	const high = Number.parseFloat(candle.high);
	const low = Number.parseFloat(candle.low);
	const close = Number.parseFloat(candle.close);
	const volume = Number.parseFloat(candle.volume);
	const time = candle.time;

	if (!Number.isFinite(open) || !Number.isFinite(close) || open <= 0 || close <= 0) {
		return [];
	}

	// Create synthetic trades from OHLCV data
	// Distribute trades across the candle interval to simulate realistic price action
	const trades: TradeEntry[] = [];
	const numTrades = Math.max(1, Math.floor(volume / 100)); // At least 1 trade per candle
	const stepMs = Math.floor(intervalMs / numTrades);

	// Start with open price
	trades.push({
		price: open,
		size: volume / numTrades,
		ts: time,
	});

	// Add trades at high and low
	if (numTrades >= 3) {
		trades.push({
			price: high,
			size: volume / numTrades,
			ts: time + Math.floor(intervalMs / 3),
		});
		trades.push({
			price: low,
			size: volume / numTrades,
			ts: time + Math.floor(intervalMs * 2 / 3),
		});
	}

	// End with close price
	trades.push({
		price: close,
		size: volume / numTrades,
		ts: time + intervalMs - 1, // Very end of candle
	});

	// Fill remaining trades interpolating between OHLC
	for (let i = trades.length; i < numTrades; i++) {
		const progress = i / numTrades;
		let price: number;
		if (progress < 0.25) {
			// First quarter: open to high
			price = open + (high - open) * (progress * 4);
		} else if (progress < 0.5) {
			// Second quarter: high to low
			price = high + (low - high) * ((progress - 0.25) * 4);
		} else if (progress < 0.75) {
			// Third quarter: low to high
			price = low + (high - low) * ((progress - 0.5) * 4);
		} else {
			// Fourth quarter: high to close
			price = high + (close - high) * ((progress - 0.75) * 4);
		}
		trades.push({
			price,
			size: volume / numTrades,
			ts: time + Math.floor(intervalMs * progress),
		});
	}

	return trades.sort((a, b) => a.ts - b.ts);
}

/**
 * Warmup historical data for active coins
 * Fetches last N hours of 3min candles and backfills market state
 * 
 * @param coins Array of coin symbols to warmup
 * @param lookbackHours Number of hours to fetch (default 24)
 * @param timeoutMs Maximum time to wait for warmup (default 30000)
 * @returns Promise resolving to warmup statistics
 */
export async function warmupHistoricalData(
	coins: string[],
	lookbackHours: number = 24,
	timeoutMs: number = 30000,
): Promise<{
	success: boolean;
	coinsLoaded: number;
	totalCandles: number;
	totalTrades: number;
	durationMs: number;
	errors: string[];
}> {
	const startTime = Date.now();
	const errors: string[] = [];
	let coinsLoaded = 0;
	let totalCandles = 0;
	let totalTrades = 0;

	if (coins.length === 0) {
		return {
			success: true,
			coinsLoaded: 0,
			totalCandles: 0,
			totalTrades: 0,
			durationMs: Date.now() - startTime,
			errors: [],
		};
	}

	console.log(`[HistoricalWarmup] Starting warmup for ${coins.length} coins (${lookbackHours}h lookback)...`);

	const endTime = Date.now();
	const startTimeMs = endTime - (lookbackHours * 60 * 60 * 1000);
	const interval = '3m'; // Use 3m candles (Hyperliquid format: 1m, 3m, 5m, 15m, 1h, 4h, 1d, 1w, 1M)
	
	console.log(`[HistoricalWarmup] Fetching ${interval} candles from ${new Date(startTimeMs).toISOString()} to ${new Date(endTime).toISOString()}`);

	// Fetch candles for all coins in parallel (with rate limiting handled by HyperliquidInfoClient)
	const warmupPromises = coins.map(async (coin) => {
		try {
			const candles = await hyperliquidInfo.getHistoricalCandles(
				coin,
				interval,
				startTimeMs,
				endTime,
			);

			if (candles.length === 0) {
				console.warn(`[HistoricalWarmup] No candles returned for ${coin}`);
				return { coin, success: false, candles: 0, trades: 0 };
			}

			// Convert candles to trade entries
			const intervalMs = 3 * 60 * 1000; // 3 minutes
			const allTrades: TradeEntry[] = [];
			
			for (const candle of candles) {
				const trades = candleToTradeEntries(candle, intervalMs);
				allTrades.push(...trades);
			}

			// Sort trades by timestamp to ensure chronological order
			allTrades.sort((a, b) => a.ts - b.ts);

			// Backfill trades into market state (bulk load)
			if (allTrades.length > 0) {
				marketState.pushHistoricalTrades(coin, allTrades);
				coinsLoaded++;
				totalCandles += candles.length;
				totalTrades += allTrades.length;
				console.log(
					`[HistoricalWarmup] Loaded ${candles.length} candles (${allTrades.length} trades) for ${coin}`,
				);
				
				// Store candles to Convex for backtesting
				try {
					const { getConvexClient } = await import('../lib/convex-client');
					const { api } = await import('../../convex/_generated/api');
					const convex = getConvexClient();
					await convex.mutation(api.dataCollection.storeCandles.storeCandles, {
						candles: candles.map(c => ({
							coin,
							timeframe: '3min' as const,
							timestamp: c.time,
							open: Number.parseFloat(c.open),
							high: Number.parseFloat(c.high),
							low: Number.parseFloat(c.low),
							close: Number.parseFloat(c.close),
							volume: Number.parseFloat(c.volume),
						})),
					});
					console.log(`[HistoricalWarmup] Stored ${candles.length} candles to Convex for ${coin}`);
				} catch (storeError) {
					console.warn(`[HistoricalWarmup] Failed to store candles to Convex for ${coin}:`, storeError);
					// Non-critical - continue even if storage fails
				}
			}

			return { coin, success: true, candles: candles.length, trades: allTrades.length };
		} catch (error) {
			const errorMsg = `Failed to warmup ${coin}: ${error instanceof Error ? error.message : String(error)}`;
			console.error(`[HistoricalWarmup] ${errorMsg}`);
			errors.push(errorMsg);
			return { coin, success: false, candles: 0, trades: 0 };
		}
	});

	// Wait for all warmups with timeout
	const timeoutPromise = new Promise<never>((_, reject) => {
		setTimeout(() => reject(new Error('Warmup timeout')), timeoutMs);
	});

	try {
		await Promise.race([
			Promise.all(warmupPromises),
			timeoutPromise,
		]);
	} catch (error) {
		if (error instanceof Error && error.message === 'Warmup timeout') {
			console.warn(`[HistoricalWarmup] Warmup timed out after ${timeoutMs}ms (some coins may be incomplete)`);
			errors.push(`Warmup timeout after ${timeoutMs}ms`);
		} else {
			throw error;
		}
	}

	const durationMs = Date.now() - startTime;
	const success = coinsLoaded > 0 && errors.length === 0;

	console.log(
		`[HistoricalWarmup] Completed: ${coinsLoaded}/${coins.length} coins, ` +
			`${totalCandles} candles, ${totalTrades} trades in ${durationMs}ms`,
	);

	if (errors.length > 0) {
		console.warn(`[HistoricalWarmup] Errors encountered: ${errors.join('; ')}`);
	}

	return {
		success,
		coinsLoaded,
		totalCandles,
		totalTrades,
		durationMs,
		errors,
	};
}

