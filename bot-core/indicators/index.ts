/**
 * Technical Indicators Module
 * 
 * Provides standard technical analysis indicators for cryptocurrency trading:
 * - EMA (Exponential Moving Average): Trend identification
 * - MACD (Moving Average Convergence Divergence): Momentum and trend changes
 * - RSI (Relative Strength Index): Overbought/oversold conditions
 * - ATR (Average True Range): Volatility measurement
 * - Volume Analysis: Trading volume patterns
 * 
 * All indicators support multiple timeframes and are optimized for real-time calculation.
 */

/**
 * Price data point with timestamp
 */
export interface PricePoint {
	price: number;
	timestamp: number;
	volume?: number;
}

/**
 * MACD indicator output
 */
export interface MACDResult {
	macd: number;
	signal: number;
	histogram: number;
}

/**
 * RSI indicator output
 */
export interface RSIResult {
	value: number;
	overbought: boolean; // > 70
	oversold: boolean; // < 30
}

/**
 * Volume analysis output
 */
export interface VolumeAnalysis {
	current: number;
	average: number;
	ratio: number; // current / average
	significance: 'low' | 'normal' | 'high'; // <0.5, 0.5-1.5, >1.5
}

/**
 * Complete indicator set for a timeframe
 */
export interface IndicatorSet {
	timestamp: number;
	price: number;
	ema20: number | null;
	ema50: number | null;
	ema200: number | null;
	macd: MACDResult | null;
	rsi7: RSIResult | null;
	rsi14: RSIResult | null;
	atr14: number | null;
	volume: VolumeAnalysis | null;
}

/**
 * Calculate Exponential Moving Average (EMA)
 * 
 * EMA gives more weight to recent prices, making it more responsive than SMA.
 * Formula: EMA = (Close - EMA_prev) * multiplier + EMA_prev
 * Where multiplier = 2 / (period + 1)
 * 
 * @param prices - Array of prices (oldest to newest)
 * @param period - Number of periods (e.g., 20, 50, 200)
 * @returns EMA value or null if insufficient data
 */
export function calculateEMA(prices: number[], period: number): number | null {
	if (!prices || prices.length < period) {
		return null;
	}

	const multiplier = 2 / (period + 1);
	
	// Start with SMA for initial EMA
	let ema = prices.slice(0, period).reduce((sum, price) => sum + price, 0) / period;
	
	// Calculate EMA for remaining prices
	for (let i = period; i < prices.length; i++) {
		ema = (prices[i] - ema) * multiplier + ema;
	}
	
	return ema;
}

/**
 * Calculate multiple EMAs at once (more efficient than separate calls)
 * 
 * @param prices - Array of prices (oldest to newest)
 * @param periods - Array of periods to calculate (e.g., [20, 50, 200])
 * @returns Object with EMA values keyed by period
 */
export function calculateEMAs(
	prices: number[],
	periods: number[]
): Record<number, number | null> {
	const result: Record<number, number | null> = {};
	
	for (const period of periods) {
		result[period] = calculateEMA(prices, period);
	}
	
	return result;
}

/**
 * Calculate MACD (Moving Average Convergence Divergence)
 * 
 * MACD shows the relationship between two EMAs and indicates momentum changes.
 * - MACD Line = 12-period EMA - 26-period EMA
 * - Signal Line = 9-period EMA of MACD Line
 * - Histogram = MACD Line - Signal Line
 * 
 * Crossovers indicate potential trend changes:
 * - MACD crosses above signal: Bullish
 * - MACD crosses below signal: Bearish
 * 
 * @param prices - Array of prices (oldest to newest)
 * @param fastPeriod - Fast EMA period (default: 12)
 * @param slowPeriod - Slow EMA period (default: 26)
 * @param signalPeriod - Signal line EMA period (default: 9)
 * @returns MACD result or null if insufficient data
 */
export function calculateMACD(
	prices: number[],
	fastPeriod = 12,
	slowPeriod = 26,
	signalPeriod = 9
): MACDResult | null {
	if (!prices || prices.length < slowPeriod + signalPeriod) {
		return null;
	}

	// Calculate fast and slow EMAs
	const fastEMA = calculateEMA(prices, fastPeriod);
	const slowEMA = calculateEMA(prices, slowPeriod);
	
	if (fastEMA === null || slowEMA === null) {
		return null;
	}

	// Calculate MACD line
	const macdLine = fastEMA - slowEMA;
	
	// Calculate MACD values for signal line
	const macdValues: number[] = [];
	const minLength = Math.max(fastPeriod, slowPeriod);
	
	for (let i = minLength; i <= prices.length; i++) {
		const slicePrice = prices.slice(0, i);
		const fast = calculateEMA(slicePrice, fastPeriod);
		const slow = calculateEMA(slicePrice, slowPeriod);
		
		if (fast !== null && slow !== null) {
			macdValues.push(fast - slow);
		}
	}
	
	// Calculate signal line (EMA of MACD)
	const signalLine = calculateEMA(macdValues, signalPeriod);
	
	if (signalLine === null) {
		return null;
	}

	return {
		macd: macdLine,
		signal: signalLine,
		histogram: macdLine - signalLine,
	};
}

/**
 * Calculate MACD series for multiple points (for charting)
 * 
 * @param prices - Array of prices (oldest to newest)
 * @param fastPeriod - Fast EMA period (default: 12)
 * @param slowPeriod - Slow EMA period (default: 26)
 * @param signalPeriod - Signal line EMA period (default: 9)
 * @returns Array of MACD results
 */
export function calculateMACDSeries(
	prices: number[],
	fastPeriod = 12,
	slowPeriod = 26,
	signalPeriod = 9
): MACDResult[] {
	const results: MACDResult[] = [];
	const minLength = slowPeriod + signalPeriod;
	
	if (prices.length < minLength) {
		return results;
	}
	
	// Calculate MACD for each point starting from minimum required
	for (let i = minLength; i <= prices.length; i++) {
		const slice = prices.slice(0, i);
		const macd = calculateMACD(slice, fastPeriod, slowPeriod, signalPeriod);
		if (macd) {
			results.push(macd);
		}
	}
	
	return results;
}

/**
 * Calculate RSI (Relative Strength Index)
 * 
 * RSI measures the speed and magnitude of price changes to identify
 * overbought (>70) or oversold (<30) conditions.
 * 
 * Formula:
 * RSI = 100 - (100 / (1 + RS))
 * Where RS = Average Gain / Average Loss over period
 * 
 * @param prices - Array of prices (oldest to newest)
 * @param period - Number of periods (common: 7 for short-term, 14 for standard)
 * @returns RSI result or null if insufficient data
 */
export function calculateRSI(prices: number[], period: number): RSIResult | null {
	if (!prices || prices.length < period + 1) {
		return null;
	}

	let gains = 0;
	let losses = 0;
	
	// Calculate initial average gain/loss
	for (let i = 1; i <= period; i++) {
		const change = prices[i] - prices[i - 1];
		if (change > 0) {
			gains += change;
		} else {
			losses += Math.abs(change);
		}
	}
	
	let avgGain = gains / period;
	let avgLoss = losses / period;
	
	// Smooth the averages using remaining data
	for (let i = period + 1; i < prices.length; i++) {
		const change = prices[i] - prices[i - 1];
		
		if (change > 0) {
			avgGain = (avgGain * (period - 1) + change) / period;
			avgLoss = (avgLoss * (period - 1)) / period;
		} else {
			avgGain = (avgGain * (period - 1)) / period;
			avgLoss = (avgLoss * (period - 1) + Math.abs(change)) / period;
		}
	}
	
	// Calculate RSI
	const rs = avgLoss === 0 ? 100 : avgGain / avgLoss;
	const rsi = 100 - (100 / (1 + rs));
	
	return {
		value: rsi,
		overbought: rsi > 70,
		oversold: rsi < 30,
	};
}

/**
 * Calculate RSI series for multiple points (for charting)
 * 
 * @param prices - Array of prices (oldest to newest)
 * @param period - Number of periods
 * @returns Array of RSI values
 */
export function calculateRSISeries(prices: number[], period: number): number[] {
	const results: number[] = [];
	const minLength = period + 1;
	
	if (prices.length < minLength) {
		return results;
	}
	
	for (let i = minLength; i <= prices.length; i++) {
		const slice = prices.slice(0, i);
		const rsi = calculateRSI(slice, period);
		if (rsi) {
			results.push(rsi.value);
		}
	}
	
	return results;
}

/**
 * Calculate ATR (Average True Range)
 * 
 * ATR measures market volatility by calculating the average of true ranges.
 * True Range = max(high - low, abs(high - prevClose), abs(low - prevClose))
 * 
 * For crypto spot/perpetual data where we only have closing prices:
 * We approximate using price changes as volatility measure.
 * 
 * @param prices - Array of prices (oldest to newest)
 * @param period - Number of periods (standard: 14)
 * @returns ATR value or null if insufficient data
 */
export function calculateATR(prices: number[], period: number): number | null {
	if (!prices || prices.length < period + 1) {
		return null;
	}

	// Calculate true ranges (using price changes as approximation)
	const trueRanges: number[] = [];
	
	for (let i = 1; i < prices.length; i++) {
		const tr = Math.abs(prices[i] - prices[i - 1]);
		trueRanges.push(tr);
	}
	
	// Calculate initial ATR (simple average of first period TRs)
	let atr = trueRanges.slice(0, period).reduce((sum, tr) => sum + tr, 0) / period;
	
	// Smooth ATR using Wilder's method
	for (let i = period; i < trueRanges.length; i++) {
		atr = (atr * (period - 1) + trueRanges[i]) / period;
	}
	
	return atr;
}

/**
 * Calculate volume analysis
 * 
 * Compares current volume to average volume to identify significant moves.
 * High volume confirms breakouts; low volume suggests weak moves.
 * 
 * @param volumes - Array of volumes (oldest to newest)
 * @param period - Period for average calculation (default: 20)
 * @returns Volume analysis or null if insufficient data
 */
export function calculateVolumeAnalysis(
	volumes: number[],
	period = 20
): VolumeAnalysis | null {
	if (!volumes || volumes.length < period) {
		return null;
	}

	const current = volumes[volumes.length - 1];
	const recentVolumes = volumes.slice(-period);
	const average = recentVolumes.reduce((sum, vol) => sum + vol, 0) / period;
	
	if (average === 0) {
		return null;
	}

	const ratio = current / average;
	
	let significance: 'low' | 'normal' | 'high';
	if (ratio < 0.5) {
		significance = 'low';
	} else if (ratio > 1.5) {
		significance = 'high';
	} else {
		significance = 'normal';
	}

	return {
		current,
		average,
		ratio,
		significance,
	};
}

/**
 * Calculate complete indicator set for a price series
 * 
 * Efficiently calculates all indicators at once for the latest point.
 * 
 * @param prices - Array of prices (oldest to newest)
 * @param volumes - Optional array of volumes
 * @param timestamp - Timestamp for the indicator set
 * @returns Complete indicator set
 */
export function calculateIndicators(
	prices: number[],
	volumes?: number[],
	timestamp?: number
): IndicatorSet {
	const latestPrice = prices[prices.length - 1] || 0;
	const ts = timestamp || Date.now();

	// Calculate EMAs
	const ema20 = calculateEMA(prices, 20);
	const ema50 = calculateEMA(prices, 50);
	const ema200 = calculateEMA(prices, 200);

	// Calculate MACD
	const macd = calculateMACD(prices);

	// Calculate RSI
	const rsi7 = calculateRSI(prices, 7);
	const rsi14 = calculateRSI(prices, 14);

	// Calculate ATR
	const atr14 = calculateATR(prices, 14);

	// Calculate volume analysis if volumes provided
	const volume = volumes && volumes.length > 0
		? calculateVolumeAnalysis(volumes)
		: null;

	return {
		timestamp: ts,
		price: latestPrice,
		ema20,
		ema50,
		ema200,
		macd,
		rsi7,
		rsi14,
		atr14,
		volume,
	};
}

/**
 * Calculate indicator series for charting
 * 
 * Returns arrays of indicator values aligned with price series.
 * Useful for displaying indicators on charts.
 * 
 * @param prices - Array of prices (oldest to newest)
 * @param options - Configuration for which indicators to include
 * @returns Object with indicator series
 */
export function calculateIndicatorSeries(
	prices: number[],
	options: {
		ema20?: boolean;
		ema50?: boolean;
		macd?: boolean;
		rsi7?: boolean;
		rsi14?: boolean;
	} = {}
): {
	ema20?: number[];
	ema50?: number[];
	macd?: MACDResult[];
	rsi7?: number[];
	rsi14?: number[];
} {
	const result: {
		ema20?: number[];
		ema50?: number[];
		macd?: MACDResult[];
		rsi7?: number[];
		rsi14?: number[];
	} = {};

	if (options.ema20) {
		result.ema20 = [];
		for (let i = 20; i <= prices.length; i++) {
			const ema = calculateEMA(prices.slice(0, i), 20);
			if (ema !== null) result.ema20.push(ema);
		}
	}

	if (options.ema50) {
		result.ema50 = [];
		for (let i = 50; i <= prices.length; i++) {
			const ema = calculateEMA(prices.slice(0, i), 50);
			if (ema !== null) result.ema50.push(ema);
		}
	}

	if (options.macd) {
		result.macd = calculateMACDSeries(prices);
	}

	if (options.rsi7) {
		result.rsi7 = calculateRSISeries(prices, 7);
	}

	if (options.rsi14) {
		result.rsi14 = calculateRSISeries(prices, 14);
	}

	return result;
}

