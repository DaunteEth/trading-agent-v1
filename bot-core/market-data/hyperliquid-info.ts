/**
 * Hyperliquid REST API Integration
 * 
 * Fetches open interest and funding rates for perpetual futures from Hyperliquid's info endpoint.
 * Implements caching to respect rate limits and avoid excessive API calls.
 */

import { config } from "../lib/config";

/**
 * Open interest data for a coin
 */
export interface OpenInterestData {
	coin: string;
	openInterest: number; // Total open interest in contracts
	timestamp: number;
}

/**
 * Funding rate data for a perpetual
 */
export interface FundingRateData {
	coin: string;
	fundingRate: number; // Current funding rate (8-hour rate)
	timestamp: number;
}

/**
 * Meta information for a perpetual market
 */
export interface PerpMeta {
	name: string;
	szDecimals: number;
}

/**
 * Asset context from Hyperliquid
 */
export interface AssetContext {
	funding: string;
	openInterest: string;
	prevDayPx: string;
	dayNtlVlm: string;
	premium: string;
	oraclePx: string;
	markPx: string;
	midPx: string;
}

/**
 * Historical candle data from Hyperliquid
 */
export interface HistoricalCandle {
	time: number; // Unix timestamp in milliseconds
	open: string; // Open price as string
	high: string; // High price as string
	low: string; // Low price as string
	close: string; // Close price as string
	volume: string; // Volume as string
}

/**
 * Metadata and asset context response
 */
interface MetaAndAssetCtxsResponse {
	universe: Array<{
		name: string;
		szDecimals: number;
	}>;
	[key: number]: AssetContext;
}

/**
 * Cache entry for REST API data
 */
interface CacheEntry<T> {
	data: T;
	timestamp: number;
}

/**
 * Hyperliquid Info API Client
 * 
 * Provides access to open interest, funding rates, and other market metadata
 * with intelligent caching to minimize API calls.
 */
export class HyperliquidInfoClient {
	private readonly restUrl: string;
	private readonly cacheTTL: number;
	private openInterestCache = new Map<string, CacheEntry<OpenInterestData>>();
	private fundingRateCache = new Map<string, CacheEntry<FundingRateData>>();
	private metaCache: CacheEntry<PerpMeta[]> | null = null;
	private lastRequestTime = 0;
	private readonly rateLimitMs: number;

	constructor(
		restUrl?: string,
		cacheTTL = 60_000, // 1 minute default cache
		rateLimitMs = 500 // 500ms between requests
	) {
		this.restUrl = restUrl ?? config.hyperliquidRestUrl ?? 'https://api.hyperliquid.xyz';
		this.cacheTTL = cacheTTL;
		this.rateLimitMs = rateLimitMs;
	}

	/**
	 * Rate limit helper - ensures minimum time between requests
	 */
	private async rateLimitWait() {
		const now = Date.now();
		const timeSinceLastRequest = now - this.lastRequestTime;
		
		if (timeSinceLastRequest < this.rateLimitMs) {
			await new Promise(resolve => 
				setTimeout(resolve, this.rateLimitMs - timeSinceLastRequest)
			);
		}
		
		this.lastRequestTime = Date.now();
	}

	/**
	 * Make a request to the Hyperliquid info endpoint
	 */
	private async request<T>(body: Record<string, unknown>): Promise<T> {
		await this.rateLimitWait();
		
		const response = await fetch(`${this.restUrl}/info`, {
			method: 'POST',
			headers: {
				'Content-Type': 'application/json',
			},
			body: JSON.stringify(body),
		});

		if (!response.ok) {
			throw new Error(
				`Hyperliquid API error: ${response.status} ${response.statusText}`
			);
		}

		return response.json() as Promise<T>;
	}

	/**
	 * Get perpetual market metadata
	 * Cached for 1 hour since this rarely changes
	 */
	async getPerpetualsMetadata(): Promise<PerpMeta[]> {
		const now = Date.now();
		
		// Check cache (1 hour TTL for meta)
		if (this.metaCache && (now - this.metaCache.timestamp) < 3_600_000) {
			return this.metaCache.data;
		}

		try {
			const rawResponse = await this.request<any>({
				type: 'metaAndAssetCtxs',
			});

			// API returns array: [{universe: [...], 0: {...}, 1: {...}}]
			const response = Array.isArray(rawResponse) ? rawResponse[0] : rawResponse;
			
			// Validate response structure
			if (!response || !response.universe || !Array.isArray(response.universe)) {
				console.warn('[HyperliquidInfo] Invalid metadata response structure');
				return this.metaCache?.data ?? [];
			}

			const meta = response.universe.map((u: any) => ({
				name: u.name,
				szDecimals: u.szDecimals,
			}));

			const now = Date.now();
			this.metaCache = {
				data: meta,
				timestamp: now,
			};

			return meta;
		} catch (error) {
			console.error('[HyperliquidInfo] Failed to fetch perpetuals metadata:', error);
			return this.metaCache?.data ?? [];
		}
	}

	/**
	 * Get open interest and funding rate data for all perpetuals
	 * Returns both from a single API call for efficiency
	 */
	async getAllMarketData(): Promise<{
		openInterest: Map<string, OpenInterestData>;
		fundingRates: Map<string, FundingRateData>;
	}> {
		try {
			const rawResponse = await this.request<any>({
				type: 'metaAndAssetCtxs',
			});

			const now = Date.now();
			const openInterest = new Map<string, OpenInterestData>();
			const fundingRates = new Map<string, FundingRateData>();

			// API returns array: [{universe: [...], 0: {...}, 1: {...}}]
			const response = Array.isArray(rawResponse) ? rawResponse[0] : rawResponse;
			
			// Validate response structure
			if (!response || !response.universe || !Array.isArray(response.universe)) {
				console.warn('[HyperliquidInfo] Invalid getAllMarketData response structure');
				// Return cached data instead of throwing
				return {
					openInterest: new Map(
						Array.from(this.openInterestCache.entries())
							.map(([coin, entry]) => [coin, entry.data])
					),
					fundingRates: new Map(
						Array.from(this.fundingRateCache.entries())
							.map(([coin, entry]) => [coin, entry.data])
					),
				};
			}

			// Process universe data
			response.universe.forEach((meta: any, index: number) => {
				const coin = meta.name;
				const assetCtx = response[index];
				
				if (assetCtx) {
					// Parse open interest
					const oi = Number.parseFloat(assetCtx.openInterest);
					if (Number.isFinite(oi)) {
						const oiData: OpenInterestData = {
							coin,
							openInterest: oi,
							timestamp: now,
						};
						openInterest.set(coin, oiData);
						this.openInterestCache.set(coin, { data: oiData, timestamp: now });
					}

					// Parse funding rate
					const fr = Number.parseFloat(assetCtx.funding);
					if (Number.isFinite(fr)) {
						const frData: FundingRateData = {
							coin,
							fundingRate: fr,
							timestamp: now,
						};
						fundingRates.set(coin, frData);
						this.fundingRateCache.set(coin, { data: frData, timestamp: now });
					}
				}
			});

			return { openInterest, fundingRates };
		} catch (error) {
			console.error('[HyperliquidInfo] Failed to fetch market data:', error);
			
			// Return cached data if available
			return {
				openInterest: new Map(
					Array.from(this.openInterestCache.entries())
						.map(([coin, entry]) => [coin, entry.data])
				),
				fundingRates: new Map(
					Array.from(this.fundingRateCache.entries())
						.map(([coin, entry]) => [coin, entry.data])
				),
			};
		}
	}

	/**
	 * Get open interest for a specific coin
	 * Uses cache to minimize API calls
	 */
	async getOpenInterest(coin: string): Promise<OpenInterestData | null> {
		const now = Date.now();
		const cached = this.openInterestCache.get(coin);
		
		// Return cached if still valid
		if (cached && (now - cached.timestamp) < this.cacheTTL) {
			return cached.data;
		}

		// Fetch fresh data for all coins (more efficient than single-coin requests)
		const { openInterest } = await this.getAllMarketData();
		return openInterest.get(coin) ?? null;
	}

	/**
	 * Get funding rate for a specific coin
	 * Uses cache to minimize API calls
	 */
	async getFundingRate(coin: string): Promise<FundingRateData | null> {
		const now = Date.now();
		const cached = this.fundingRateCache.get(coin);
		
		// Return cached if still valid
		if (cached && (now - cached.timestamp) < this.cacheTTL) {
			return cached.data;
		}

		// Fetch fresh data for all coins
		const { fundingRates } = await this.getAllMarketData();
		return fundingRates.get(coin) ?? null;
	}

	/**
	 * Get both open interest and funding rate for a coin
	 * More efficient than separate calls
	 */
	async getMarketInfo(coin: string): Promise<{
		openInterest: OpenInterestData | null;
		fundingRate: FundingRateData | null;
	}> {
		const now = Date.now();
		const oiCached = this.openInterestCache.get(coin);
		const frCached = this.fundingRateCache.get(coin);
		
		// Check if both are cached and valid
		const oiValid = oiCached && (now - oiCached.timestamp) < this.cacheTTL;
		const frValid = frCached && (now - frCached.timestamp) < this.cacheTTL;
		
		if (oiValid && frValid) {
			return {
				openInterest: oiCached.data,
				fundingRate: frCached.data,
			};
		}

		// Fetch fresh data
		const { openInterest, fundingRates } = await this.getAllMarketData();
		
		return {
			openInterest: openInterest.get(coin) ?? null,
			fundingRate: fundingRates.get(coin) ?? null,
		};
	}

	/**
	 * Calculate average open interest over recent cache history
	 * Useful for detecting unusual open interest changes
	 */
	getAverageOpenInterest(coin: string): number | null {
		const cached = this.openInterestCache.get(coin);
		if (!cached) return null;
		
		// For now, return current value
		// In production, you might want to track historical values
		return cached.data.openInterest;
	}

	/**
	 * Clear all caches
	 */
	clearCache() {
		this.openInterestCache.clear();
		this.fundingRateCache.clear();
		this.metaCache = null;
	}

	/**
	 * Clear cache for a specific coin
	 */
	clearCoinCache(coin: string) {
		this.openInterestCache.delete(coin);
		this.fundingRateCache.delete(coin);
	}

	/**
	 * Get historical candles for a coin
	 * @param coin Coin symbol (e.g., "BTC")
	 * @param interval Candle interval: "1m", "3m", "1h", "4h"
	 * @param startTime Start timestamp in milliseconds
	 * @param endTime End timestamp in milliseconds
	 * @returns Array of historical candles
	 */
	async getHistoricalCandles(
		coin: string,
		interval: string,
		startTime: number,
		endTime: number,
	): Promise<HistoricalCandle[]> {
		try {
			const rawResponse = await this.request<any>({
				type: 'candleSnapshot',
				req: {
					coin,
					interval,
					startTime,
					endTime,
				},
			});

			// API returns array of candles: [{t, T, s, i, o, c, h, l, v, n}, ...]
			// where t=time, o=open, h=high, l=low, c=close, v=volume
			if (!Array.isArray(rawResponse)) {
				console.warn(`[HyperliquidInfo] Invalid candleSnapshot response structure for ${coin}`);
				return [];
			}

			// Map API format to our HistoricalCandle format
			return rawResponse
				.filter((candle: any) => 
					candle &&
					typeof candle.t === 'number' &&
					candle.o && candle.h && candle.l && candle.c && candle.v
				)
				.map((candle: any) => ({
					time: candle.t,
					open: candle.o,
					high: candle.h,
					low: candle.l,
					close: candle.c,
					volume: candle.v,
				}));
		} catch (error) {
			console.error(`[HyperliquidInfo] Failed to fetch historical candles for ${coin}:`, error);
			return [];
		}
	}
}

/**
 * Singleton instance for global use
 */
export const hyperliquidInfo = new HyperliquidInfoClient();

/**
 * Helper to format funding rate as percentage
 */
export function formatFundingRate(rate: number): string {
	return `${(rate * 100).toFixed(4)}%`;
}

/**
 * Interpret funding rate sentiment
 */
export function interpretFundingRate(rate: number): {
	sentiment: 'bullish' | 'neutral' | 'bearish';
	description: string;
} {
	// Funding rate interpretation for 8-hour periods
	if (rate > 0.0001) {
		// Positive rate: longs pay shorts (bullish sentiment, potential reversal down)
		return {
			sentiment: 'bearish',
			description: 'High positive funding - longs dominant, potential reversal down',
		};
	} else if (rate < -0.0001) {
		// Negative rate: shorts pay longs (bearish sentiment, potential reversal up)
		return {
			sentiment: 'bullish',
			description: 'Negative funding - shorts dominant, potential reversal up',
		};
	} else {
		return {
			sentiment: 'neutral',
			description: 'Neutral funding - balanced market',
		};
	}
}

