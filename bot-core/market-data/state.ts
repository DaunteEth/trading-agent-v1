import { config } from "../lib/config";
import type { MarketQuote } from "../lib/types";
import { validateTimestampOrder } from "../lib/timestamp-utils";
import { calculateIndicators, type IndicatorSet } from "../indicators";

const MAX_HISTORY = Math.max(
	config.strategy.supportResistanceLookbackSamples * 2,
	Math.ceil(config.strategy.minSamples * 3),
	360,
);

type TradeEntry = {
	price: number;
	size: number;
	ts: number;
};

/**
 * Timeframe definitions for multi-timeframe analysis
 */
export type Timeframe = '1min' | '3min' | '1hour' | '4hour';

/**
 * Time intervals in milliseconds for each timeframe
 */
const TIMEFRAME_MS: Record<Timeframe, number> = {
	'1min': 60_000,
	'3min': 180_000,
	'1hour': 3_600_000,
	'4hour': 14_400_000,
};

/**
 * OHLCV candle for aggregated timeframes
 */
export interface Candle {
	timestamp: number;
	open: number;
	high: number;
	low: number;
	close: number;
	volume: number;
}

/**
 * Multi-timeframe context for a coin
 */
export interface MultiTimeframeContext {
	coin: string;
	current: {
		price: number;
		timestamp: number;
	};
	'1min'?: {
		candles: Candle[];
		indicators: IndicatorSet | null;
	};
	'3min'?: {
		candles: Candle[];
		indicators: IndicatorSet | null;
	};
	'1hour'?: {
		candles: Candle[];
		indicators: IndicatorSet | null;
	};
	'4hour'?: {
		candles: Candle[];
		indicators: IndicatorSet | null;
	};
}

class MarketState {
	private quotes = new Map<string, MarketQuote>();
	private trades = new Map<string, TradeEntry[]>();
	// Aggregated candles per timeframe
	private candles = new Map<string, Map<Timeframe, Candle[]>>();
	// Cached indicators per timeframe
	private indicatorCache = new Map<string, Map<Timeframe, { indicators: IndicatorSet; computedAt: number }>>();

	updateQuote(quote: MarketQuote) {
		this.quotes.set(quote.coin, quote);
	}

	pushTrade(coin: string, trade: TradeEntry) {
		const history = this.trades.get(coin) ?? [];
		
		// Validate timestamp ordering before adding
		if (history.length > 0) {
			const lastTs = history[history.length - 1]?.ts ?? 0;
			const orderCheck = validateTimestampOrder([lastTs, trade.ts]);
			if (!orderCheck.isValid) {
				console.warn(
					`[MarketState] Out-of-order timestamp detected for ${coin}: ` +
						`${lastTs} -> ${trade.ts} (diff: ${trade.ts - lastTs}ms). ` +
						`This may indicate async queue processing delays.`,
				);
			}
		}
		
		history.push(trade);
		if (history.length > MAX_HISTORY) {
			history.splice(0, history.length - MAX_HISTORY);
		}
		this.trades.set(coin, history);
		
		// OPTIMIZATION: Update candles more frequently for better indicator accuracy
		// Update every 3rd trade (balanced between performance and data freshness)
		if (history.length % 3 === 0) {
			this.updateCandles(coin, trade);
		}
	}

	/**
	 * Push historical trades in bulk (for warmup)
	 * Validates timestamps, backfills candles efficiently, and computes indicators
	 * Does NOT trigger real-time historical recording (avoid duplicates)
	 */
	pushHistoricalTrades(coin: string, trades: TradeEntry[]) {
		if (trades.length === 0) return;

		// Sort trades by timestamp to ensure chronological order
		const sortedTrades = [...trades].sort((a, b) => a.ts - b.ts);

		// Validate no duplicates and timestamps are sequential
		const existingHistory = this.trades.get(coin) ?? [];
		const existingTimestamps = new Set(existingHistory.map(t => t.ts));
		
		const uniqueTrades = sortedTrades.filter(trade => {
			if (existingTimestamps.has(trade.ts)) {
				return false; // Skip duplicates
			}
			return true;
		});

		if (uniqueTrades.length === 0) {
			console.log(`[MarketState] All ${trades.length} historical trades for ${coin} already exist, skipping`);
			return;
		}

		// Merge with existing history (preserve chronological order)
		const mergedHistory = [...existingHistory, ...uniqueTrades].sort((a, b) => a.ts - b.ts);

		// Trim to MAX_HISTORY if needed (keep most recent)
		if (mergedHistory.length > MAX_HISTORY) {
			mergedHistory.splice(0, mergedHistory.length - MAX_HISTORY);
		}

		this.trades.set(coin, mergedHistory);

		// Backfill candles for all timeframes
		// Process in batches to avoid blocking
		if (!this.candles.has(coin)) {
			this.candles.set(coin, new Map());
		}

		const coinCandles = this.candles.get(coin)!;
		const timeframes: Timeframe[] = ['1min', '3min', '1hour', '4hour'];

		// Process each timeframe
		for (const timeframe of timeframes) {
			const intervalMs = TIMEFRAME_MS[timeframe];
			const candles = coinCandles.get(timeframe) ?? [];
			
			// Process trades in chronological order to build candles
			for (const trade of uniqueTrades) {
				const candleTimestamp = Math.floor(trade.ts / intervalMs) * intervalMs;
				const lastCandle = candles[candles.length - 1];

				if (!lastCandle || lastCandle.timestamp !== candleTimestamp) {
					// New candle
					candles.push({
						timestamp: candleTimestamp,
						open: trade.price,
						high: trade.price,
						low: trade.price,
						close: trade.price,
						volume: trade.size,
					});
				} else {
					// Update existing candle
					lastCandle.high = Math.max(lastCandle.high, trade.price);
					lastCandle.low = Math.min(lastCandle.low, trade.price);
					lastCandle.close = trade.price;
					lastCandle.volume += trade.size;
				}
			}

			// Keep only recent candles (last 200 per timeframe)
			if (candles.length > 200) {
				candles.splice(0, candles.length - 200);
			}

			coinCandles.set(timeframe, candles);
		}

		// Clear indicator cache for this coin (will be recomputed on next request)
		this.clearIndicatorCache(coin);

		console.log(
			`[MarketState] Loaded ${uniqueTrades.length} historical trades for ${coin} ` +
				`(${existingHistory.length} existing, ${mergedHistory.length} total)`,
		);
	}

	/**
	 * Update candle data for all timeframes when new trade arrives
	 * OPTIMIZATION: Only processes primary timeframes (3min, 4hour) to reduce overhead
	 * Also records candles to historical recorder for backtesting
	 */
	private updateCandles(coin: string, trade: TradeEntry) {
		if (!this.candles.has(coin)) {
			this.candles.set(coin, new Map());
		}
		
		const coinCandles = this.candles.get(coin)!;
		// OPTIMIZATION: Only process 3min and 4hour timeframes (most important for decisions)
		const timeframes: Timeframe[] = ['3min', '4hour'];
		
		for (const timeframe of timeframes) {
			const intervalMs = TIMEFRAME_MS[timeframe];
			const candles = coinCandles.get(timeframe) ?? [];
			
			// Determine which candle this trade belongs to
			const candleTimestamp = Math.floor(trade.ts / intervalMs) * intervalMs;
			
			// Find existing candle for this timestamp
			const existingIndex = candles.findIndex(c => c.timestamp === candleTimestamp);
			
			let candle: Candle;
			if (existingIndex === -1) {
				// Create new candle
				candle = {
					timestamp: candleTimestamp,
					open: trade.price,
					high: trade.price,
					low: trade.price,
					close: trade.price,
					volume: trade.size,
				};
				candles.push(candle);
			} else {
				// Update existing candle (in-place for performance)
				candle = candles[existingIndex];
				candle.high = Math.max(candle.high, trade.price);
				candle.low = Math.min(candle.low, trade.price);
				candle.close = trade.price;
				candle.volume += trade.size;
			}
			
			// Record completed candle to historical recorder (when candle closes)
			// Record when we're about to start a new candle (previous one is complete)
			const nextCandleTimestamp = candleTimestamp + intervalMs;
			if (trade.ts >= nextCandleTimestamp - 1000) {
				// Candle is closing (within 1 second of next candle start)
				// Record the completed candle (fire-and-forget to avoid blocking)
				// Validate candle data before recording
				if (
					candle.timestamp > 0 &&
					candle.open > 0 &&
					candle.high >= candle.low &&
					candle.close > 0 &&
					candle.volume >= 0 &&
					Math.abs(candle.high - candle.low) <= candle.open * 0.5 // Sanity check: candle range < 50% of open
				) {
					import("../data-collection/historical-recorder")
						.then(({ historicalRecorder }) => {
							historicalRecorder.recordCandle(coin, timeframe, { ...candle }); // Clone to avoid mutation
						})
						.catch((error) => {
							// Fail silently - historical recording is optional
							console.debug(`[MarketState] Failed to record historical candle: ${error}`);
						});
				} else {
					console.warn(`[MarketState] Invalid candle data detected, skipping historical record:`, candle);
				}
			}
			
			// Keep only last 200 candles per timeframe
			if (candles.length > 200) {
				candles.shift(); // Remove oldest
			}
			
			coinCandles.set(timeframe, candles);
		}
	}

	getQuote(coin: string): MarketQuote | undefined {
		return this.quotes.get(coin);
	}

	getPrices(coin: string): number[] {
		return (this.trades.get(coin) ?? []).map((trade) => trade.price);
	}

	getTimestamps(coin: string): number[] {
		return (this.trades.get(coin) ?? []).map((trade) => trade.ts);
	}
	
	/**
	 * Get volumes for a coin (from trade sizes)
	 */
	getVolumes(coin: string): number[] {
		return (this.trades.get(coin) ?? []).map((trade) => trade.size);
	}

	/**
	 * Get candles for a specific timeframe
	 */
	getCandles(coin: string, timeframe: Timeframe): Candle[] {
		const coinCandles = this.candles.get(coin);
		if (!coinCandles) return [];
		return coinCandles.get(timeframe) ?? [];
	}

	/**
	 * Get indicators for a specific timeframe
	 * Uses cache with 30-second TTL to avoid recomputing on every call
	 */
	getIndicators(coin: string, timeframe: Timeframe): IndicatorSet | null {
		// Check cache first
		const coinCache = this.indicatorCache.get(coin);
		const cached = coinCache?.get(timeframe);
		const now = Date.now();
		
		if (cached && (now - cached.computedAt) < 30_000) {
			return cached.indicators;
		}
		
		// Compute fresh indicators
		const candles = this.getCandles(coin, timeframe);
		// REDUCED: Only need 5 candles minimum (15min for 3min timeframe)
		// Indicators are approximate with low sample count but better than nothing
		if (candles.length < 5) {
			return null;
		}
		
		const prices = candles.map(c => c.close);
		const volumes = candles.map(c => c.volume);
		const timestamp = candles[candles.length - 1]?.timestamp ?? now;
		
		const indicators = calculateIndicators(prices, volumes, timestamp);
		
		// Update cache
		if (!this.indicatorCache.has(coin)) {
			this.indicatorCache.set(coin, new Map());
		}
		this.indicatorCache.get(coin)!.set(timeframe, {
			indicators,
			computedAt: now,
		});
		
		return indicators;
	}

	/**
	 * Get multi-timeframe context for a coin
	 * Includes candles and indicators for all timeframes
	 */
	getMultiTimeframeContext(coin: string): MultiTimeframeContext {
		const trades = this.trades.get(coin) ?? [];
		const currentPrice = trades[trades.length - 1]?.price ?? 0;
		const currentTimestamp = trades[trades.length - 1]?.ts ?? Date.now();
		
		const context: MultiTimeframeContext = {
			coin,
			current: {
				price: currentPrice,
				timestamp: currentTimestamp,
			},
		};
		
		// Add data for each timeframe
		const timeframes: Timeframe[] = ['1min', '3min', '1hour', '4hour'];
		
		for (const timeframe of timeframes) {
			const candles = this.getCandles(coin, timeframe);
			if (candles.length > 0) {
				context[timeframe] = {
					candles,
					indicators: this.getIndicators(coin, timeframe),
				};
			}
		}
		
		return context;
	}
	
	/**
	 * Clear indicator cache for a coin (useful after configuration changes)
	 */
	clearIndicatorCache(coin?: string) {
		if (coin) {
			this.indicatorCache.delete(coin);
		} else {
			this.indicatorCache.clear();
		}
	}

	/**
	 * Clear all market data (for backtesting isolation)
	 */
	clear() {
		this.quotes.clear();
		this.trades.clear();
		this.candles.clear();
		this.indicatorCache.clear();
	}
}

export const marketState = new MarketState();

export type { TradeEntry };
