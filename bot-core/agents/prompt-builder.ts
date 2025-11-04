/**
 * Competition-Style Prompt Builder
 * 
 * Generates comprehensive market context prompts matching professional trading
 * competition formats. Includes multi-timeframe indicators, open interest, 
 * funding rates, and account information.
 */

import { marketState, type Timeframe, type Candle } from "../market-data/state";
import { hyperliquidInfo } from "../market-data/hyperliquid-info";
import { getPortfolioState } from "../execution/executor";
import type { IndicatorSet } from "../indicators";
import { calculateIndicatorSeries } from "../indicators";

/**
 * Position information for account summary
 */
export interface PositionInfo {
	symbol: string;
	quantity: number;
	entry_price: number;
	current_price: number;
	liquidation_price?: number;
	unrealized_pnl: number;
	leverage: number;
	exit_plan?: {
		profit_target: number;
		stop_loss: number;
		invalidation_condition?: string;
	};
	confidence?: number;
	risk_usd?: number;
	notional_usd?: number;
}

/**
 * Complete prompt data structure matching competition format
 */
export interface CompetitionPromptData {
	// Metadata
	coin: string;
	timestamp: number;
	invocationCount: number;
	minutesSinceStart: number;
	
	// Current market state
	current: {
		price: number;
		ema20: number | null;
		macd: number | null;
		rsi7: number | null;
		rsi14: number | null;
	};
	
	// Open interest and funding
	openInterest?: {
		latest: number;
		average: number;
	};
	fundingRate?: number;
	
	// Intraday series (3min timeframe, last 10 points)
	intraday: {
		midPrices: number[];
		ema20Series: number[];
		macdSeries: number[];
		rsi7Series: number[];
		rsi14Series: number[];
	};
	
	// Longer-term context (4hour timeframe, last 10 candles)
	longerTerm: {
		ema20: number | null;
		ema50: number | null;
		atr3: number | null;
		atr14: number | null;
		volume: number | null;
		avgVolume: number | null;
		macdSeries: number[];
		rsi14Series: number[];
	};
	
	// Account information
	account: {
		totalReturnPercent: number;
		availableCash: number;
		accountValue: number;
		positions: PositionInfo[];
		sharpeRatio: number;
	};
}

/**
 * Build a competition-style prompt for a specific coin
 * 
 * @param coin - Coin symbol (e.g., 'BTC', 'ETH')
 * @param invocationCount - Number of times the agent has been invoked
 * @param minutesSinceStart - Minutes since trading started
 * @returns Formatted prompt string
 */
export async function buildCompetitionStylePrompt(
	coin: string,
	invocationCount = 0,
	minutesSinceStart = 0
): Promise<string> {
	const data = await gatherPromptData(coin, invocationCount, minutesSinceStart);
	return formatPrompt(data);
}

/**
 * Gather all data needed for the competition-style prompt
 */
export async function gatherPromptData(
	coin: string,
	invocationCount = 0,
	minutesSinceStart = 0
): Promise<CompetitionPromptData> {
	const timestamp = Date.now();
	
	// Get multi-timeframe context
	const multiframe = marketState.getMultiTimeframeContext(coin);
	
	// Get 3min indicators (primary timeframe)
	const primaryIndicators = marketState.getIndicators(coin, '3min');
	
	// Get 4hour indicators (confirmation timeframe)
	const confirmatoryIndicators = marketState.getIndicators(coin, '4hour');
	
	// Get intraday series (last 10 points from 3min timeframe)
	const intradayCandles = marketState.getCandles(coin, '3min').slice(-10);
	const intradayPrices = intradayCandles.map(c => c.close);
	
	// Calculate indicator series for intraday
	const intradaySeries = intradayPrices.length >= 20
		? calculateIndicatorSeries(intradayPrices, {
				ema20: true,
				macd: true,
				rsi7: true,
				rsi14: true,
		  })
		: { ema20: [], macd: [], rsi7: [], rsi14: [] };
	
	// Get 4hour series (last 10 candles)
	const longerTermCandles = marketState.getCandles(coin, '4hour').slice(-10);
	const longerTermPrices = longerTermCandles.map(c => c.close);
	
	// Calculate indicator series for 4hour
	const longerTermSeries = longerTermPrices.length >= 20
		? calculateIndicatorSeries(longerTermPrices, {
				macd: true,
				rsi14: true,
		  })
		: { macd: [], rsi14: [] };
	
	// Get open interest and funding rate
	let openInterestData: { latest: number; average: number } | undefined;
	let fundingRate: number | undefined;
	
	try {
		const marketInfo = await hyperliquidInfo.getMarketInfo(coin);
		
		if (marketInfo.openInterest) {
			openInterestData = {
				latest: marketInfo.openInterest.openInterest,
				average: hyperliquidInfo.getAverageOpenInterest(coin) ?? marketInfo.openInterest.openInterest,
			};
		}
		
		if (marketInfo.fundingRate) {
			fundingRate = marketInfo.fundingRate.fundingRate;
		}
	} catch (error) {
		console.warn(`[PromptBuilder] Failed to fetch Hyperliquid info for ${coin}:`, error);
	}
	
	// Get portfolio state
	const portfolio = getPortfolioState();
	const position = portfolio.positions[coin];
	
	// Calculate account metrics
	const startingBalance = 10000; // This should come from config
	const totalReturnPercent = ((portfolio.equity - startingBalance) / startingBalance) * 100;
	
	// Build position info
	const positions: PositionInfo[] = [];
	if (position && position.size > 0) {
		const currentPrice = multiframe.current.price;
		const unrealizedPnl = (currentPrice - position.avgEntryPrice) * position.size;
		
		positions.push({
			symbol: coin,
			quantity: position.size,
			entry_price: position.avgEntryPrice,
			current_price: currentPrice,
			unrealized_pnl: unrealizedPnl,
			leverage: 1, // Paper trading doesn't use leverage by default
			exit_plan: position.stopPrice && position.targetPrice
				? {
						profit_target: position.targetPrice,
						stop_loss: position.stopPrice,
				  }
				: undefined,
			notional_usd: position.size * currentPrice,
		});
	}
	
	return {
		coin,
		timestamp,
		invocationCount,
		minutesSinceStart,
		
		current: {
			price: multiframe.current.price,
			ema20: primaryIndicators?.ema20 ?? null,
			macd: primaryIndicators?.macd?.macd ?? null,
			rsi7: primaryIndicators?.rsi7?.value ?? null,
			rsi14: primaryIndicators?.rsi14?.value ?? null,
		},
		
		openInterest: openInterestData,
		fundingRate,
		
		intraday: {
			midPrices: intradayPrices,
			ema20Series: intradaySeries.ema20 ?? [],
			macdSeries: intradaySeries.macd?.map(m => m.macd) ?? [],
			rsi7Series: intradaySeries.rsi7 ?? [],
			rsi14Series: intradaySeries.rsi14 ?? [],
		},
		
		longerTerm: {
			ema20: confirmatoryIndicators?.ema20 ?? null,
			ema50: confirmatoryIndicators?.ema50 ?? null,
			atr3: null, // Would need 3-period ATR calculation
			atr14: confirmatoryIndicators?.atr14 ?? null,
			volume: confirmatoryIndicators?.volume?.current ?? null,
			avgVolume: confirmatoryIndicators?.volume?.average ?? null,
			macdSeries: longerTermSeries.macd?.map(m => m.macd) ?? [],
			rsi14Series: longerTermSeries.rsi14 ?? [],
		},
		
		account: {
			totalReturnPercent,
			availableCash: portfolio.balance,
			accountValue: portfolio.equity,
			positions,
			sharpeRatio: 0, // Would need historical returns to calculate
		},
	};
}

/**
 * Format prompt data into competition-style text
 */
function formatPrompt(data: CompetitionPromptData): string {
	const sections: string[] = [];
	
	// Header
	sections.push(`It has been ${data.minutesSinceStart} minutes since you started trading.`);
	sections.push(`The current time is ${new Date(data.timestamp).toISOString()} and you've been invoked ${data.invocationCount} times.`);
	sections.push(`Below, we are providing you with a variety of state data, price data, and predictive signals so you can discover alpha.`);
	sections.push(`Below that is your current account information, value, performance, positions, etc.\n`);
	
	sections.push(`ALL OF THE PRICE OR SIGNAL DATA BELOW IS ORDERED: OLDEST → NEWEST\n`);
	sections.push(`Timeframes note: Unless stated otherwise in a section title, intraday series are provided at 3-minute intervals. If a coin uses a different interval, it is explicitly stated in that coin's section.\n`);
	
	// Current market state
	sections.push(`CURRENT MARKET STATE FOR ${data.coin}`);
	sections.push(`ALL ${data.coin} DATA\n`);
	sections.push(`current_price = ${formatNumber(data.current.price, 5)}, current_ema20 = ${formatNumber(data.current.ema20, 5)}, current_macd = ${formatNumber(data.current.macd, 3)}, current_rsi (7 period) = ${formatNumber(data.current.rsi7, 3)}\n`);
	
	// Open interest and funding
	if (data.openInterest || data.fundingRate !== undefined) {
		sections.push(`In addition, here is the latest ${data.coin} open interest and funding rate for perps (the instrument you are trading):\n`);
		
		if (data.openInterest) {
			sections.push(`Open Interest: Latest: ${formatNumber(data.openInterest.latest, 2)} Average: ${formatNumber(data.openInterest.average, 2)}\n`);
		}
		
		if (data.fundingRate !== undefined) {
			sections.push(`Funding Rate: ${formatExponential(data.fundingRate)}\n`);
		}
	}
	
	// Intraday series
	sections.push(`Intraday series (by minute, oldest → latest):\n`);
	sections.push(`Mid prices: ${formatArray(data.intraday.midPrices, 1)}\n`);
	sections.push(`EMA indicators (20-period): ${formatArray(data.intraday.ema20Series, 3)}\n`);
	sections.push(`MACD indicators: ${formatArray(data.intraday.macdSeries, 3)}\n`);
	sections.push(`RSI indicators (7-Period): ${formatArray(data.intraday.rsi7Series, 3)}\n`);
	sections.push(`RSI indicators (14-Period): ${formatArray(data.intraday.rsi14Series, 3)}\n`);
	
	// Longer-term context
	sections.push(`Longer-term context (4-hour timeframe):\n`);
	sections.push(`20-Period EMA: ${formatNumber(data.longerTerm.ema20, 3)} vs. 50-Period EMA: ${formatNumber(data.longerTerm.ema50, 3)}\n`);
	
	if (data.longerTerm.atr3 !== null && data.longerTerm.atr14 !== null) {
		sections.push(`3-Period ATR: ${formatNumber(data.longerTerm.atr3, 3)} vs. 14-Period ATR: ${formatNumber(data.longerTerm.atr14, 3)}\n`);
	}
	
	if (data.longerTerm.volume !== null && data.longerTerm.avgVolume !== null) {
		sections.push(`Current Volume: ${formatNumber(data.longerTerm.volume, 3)} vs. Average Volume: ${formatNumber(data.longerTerm.avgVolume, 3)}\n`);
	}
	
	sections.push(`MACD indicators: ${formatArray(data.longerTerm.macdSeries, 3)}\n`);
	sections.push(`RSI indicators (14-Period): ${formatArray(data.longerTerm.rsi14Series, 3)}\n`);
	
	// Account information
	sections.push(`HERE IS YOUR ACCOUNT INFORMATION & PERFORMANCE\n`);
	sections.push(`Current Total Return (percent): ${data.account.totalReturnPercent.toFixed(2)}%\n`);
	sections.push(`Available Cash: ${data.account.availableCash.toFixed(2)}\n`);
	sections.push(`Current Account Value: ${data.account.accountValue.toFixed(2)}\n`);
	
	if (data.account.positions.length > 0) {
		sections.push(`Current live positions & performance: ${JSON.stringify(data.account.positions[0])}\n`);
	} else {
		sections.push(`Current live positions & performance: No open positions\n`);
	}
	
	sections.push(`Sharpe Ratio: ${data.account.sharpeRatio.toFixed(3)}\n`);
	
	return sections.join('\n');
}

/**
 * Format a number with specified decimal places
 */
function formatNumber(value: number | null, decimals: number): string {
	if (value === null || value === undefined || !Number.isFinite(value)) {
		return 'n/a';
	}
	return value.toFixed(decimals);
}

/**
 * Format an array of numbers
 */
function formatArray(values: number[], decimals: number): string {
	if (!values || values.length === 0) {
		return '[]';
	}
	return '[' + values.map(v => formatNumber(v, decimals)).join(', ') + ']';
}

/**
 * Format small numbers in exponential notation
 */
function formatExponential(value: number): string {
	if (Math.abs(value) < 0.0001) {
		return value.toExponential(2);
	}
	return value.toFixed(6);
}

/**
 * Get a simplified prompt for testing (without external API calls)
 */
export function buildSimplePrompt(coin: string): string {
	const multiframe = marketState.getMultiTimeframeContext(coin);
	const indicators = marketState.getIndicators(coin, '3min');
	const portfolio = getPortfolioState();
	
	const lines = [
		`Market Data for ${coin}:`,
		`Current Price: ${multiframe.current.price.toFixed(2)}`,
		`EMA20: ${indicators?.ema20?.toFixed(2) ?? 'n/a'}`,
		`MACD: ${indicators?.macd?.macd.toFixed(3) ?? 'n/a'}`,
		`RSI(7): ${indicators?.rsi7?.value.toFixed(2) ?? 'n/a'}`,
		`RSI(14): ${indicators?.rsi14?.value.toFixed(2) ?? 'n/a'}`,
		``,
		`Account:`,
		`Balance: $${portfolio.balance.toFixed(2)}`,
		`Equity: $${portfolio.equity.toFixed(2)}`,
		`Open Risk: $${portfolio.openRisk.toFixed(2)}`,
	];
	
	return lines.join('\n');
}

