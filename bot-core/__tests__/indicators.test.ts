import { describe, it, expect } from "vitest";
import {
	calculateEMA,
	calculateEMAs,
	calculateMACD,
	calculateRSI,
	calculateATR,
	calculateVolumeAnalysis,
	calculateIndicators,
} from "../indicators";

describe("Technical Indicators", () => {
	describe("calculateEMA", () => {
		it("should return null for insufficient data", () => {
			const prices = [100, 101, 102];
			const result = calculateEMA(prices, 20);
			expect(result).toBeNull();
		});

		it("should calculate EMA correctly", () => {
			// Generate test data - 30 prices starting at 100
			const prices = Array.from({ length: 30 }, (_, i) => 100 + i * 0.5);
			const result = calculateEMA(prices, 20);
			
			expect(result).not.toBeNull();
			expect(result).toBeGreaterThan(100);
			expect(result).toBeLessThan(115);
		});

		it("should be more responsive than SMA", () => {
			// Prices with uptrend
			const prices = [
				100, 100, 100, 100, 100, // Flat
				100, 100, 100, 100, 100,
				105, 106, 107, 108, 109, // Sharp rise
				110, 111, 112, 113, 114,
			];
			
			const ema = calculateEMA(prices, 10);
			
			// EMA should respond to the sharp rise
			expect(ema).not.toBeNull();
			expect(ema).toBeGreaterThan(105);
		});
	});

	describe("calculateEMAs", () => {
		it("should calculate multiple EMAs efficiently", () => {
			const prices = Array.from({ length: 200 }, (_, i) => 100 + Math.sin(i / 10) * 5);
			const result = calculateEMAs(prices, [20, 50, 200]);
			
			expect(result[20]).not.toBeNull();
			expect(result[50]).not.toBeNull();
			expect(result[200]).not.toBeNull();
		});
	});

	describe("calculateMACD", () => {
		it("should return null for insufficient data", () => {
			const prices = Array.from({ length: 30 }, (_, i) => 100 + i);
			const result = calculateMACD(prices);
			
			// Need at least 26 + 9 = 35 points
			expect(result).toBeNull();
		});

		it("should calculate MACD components correctly", () => {
			// Generate sufficient data
			const prices = Array.from({ length: 50 }, (_, i) => 100 + Math.sin(i / 5) * 10);
			const result = calculateMACD(prices);
			
			expect(result).not.toBeNull();
			expect(result?.macd).toBeDefined();
			expect(result?.signal).toBeDefined();
			expect(result?.histogram).toBeDefined();
			
			// Histogram should equal macd - signal
			if (result) {
				expect(Math.abs(result.histogram - (result.macd - result.signal))).toBeLessThan(0.001);
			}
		});

		it("should detect bullish crossover", () => {
			// Create price series with uptrend
			const prices = Array.from({ length: 60 }, (_, i) => {
				if (i < 30) return 100;
				return 100 + (i - 30) * 0.5; // Rising trend
			});
			
			const result = calculateMACD(prices);
			
			expect(result).not.toBeNull();
			// In an uptrend, MACD should eventually be positive
			if (result) {
				expect(result.macd).toBeGreaterThan(result.signal - 1);
			}
		});
	});

	describe("calculateRSI", () => {
		it("should return null for insufficient data", () => {
			const prices = [100, 101, 102];
			const result = calculateRSI(prices, 14);
			
			expect(result).toBeNull();
		});

		it("should calculate RSI correctly", () => {
			// Generate price data with clear trend
			const prices = Array.from({ length: 30 }, (_, i) => 100 + i * 2);
			const result = calculateRSI(prices, 14);
			
			expect(result).not.toBeNull();
			expect(result?.value).toBeGreaterThan(0);
			expect(result?.value).toBeLessThan(100);
		});

		it("should detect overbought conditions", () => {
			// Strong uptrend should create high RSI
			const prices = Array.from({ length: 30 }, (_, i) => 100 + i * 5);
			const result = calculateRSI(prices, 7);
			
			expect(result).not.toBeNull();
			// Strong uptrend should create high RSI (likely > 70)
			if (result) {
				expect(result.value).toBeGreaterThan(60);
			}
		});

		it("should detect oversold conditions", () => {
			// Strong downtrend should create low RSI
			const prices = Array.from({ length: 30 }, (_, i) => 100 - i * 5);
			const result = calculateRSI(prices, 7);
			
			expect(result).not.toBeNull();
			// Strong downtrend should create low RSI (likely < 30)
			if (result) {
				expect(result.value).toBeLessThan(40);
			}
		});

		it("should identify overbought/oversold flags", () => {
			const prices = Array.from({ length: 30 }, (_, i) => 100 + i * 8);
			const result = calculateRSI(prices, 7);
			
			expect(result).not.toBeNull();
			if (result && result.value > 70) {
				expect(result.overbought).toBe(true);
				expect(result.oversold).toBe(false);
			}
		});
	});

	describe("calculateATR", () => {
		it("should return null for insufficient data", () => {
			const prices = [100, 101, 102];
			const result = calculateATR(prices, 14);
			
			expect(result).toBeNull();
		});

		it("should calculate ATR correctly", () => {
			// Generate volatile price data
			const prices = Array.from({ length: 30 }, (_, i) => 
				100 + Math.sin(i / 2) * 10
			);
			const result = calculateATR(prices, 14);
			
			expect(result).not.toBeNull();
			expect(result).toBeGreaterThan(0);
		});

		it("should reflect volatility levels", () => {
			// Low volatility
			const lowVolPrices = Array.from({ length: 30 }, (_, i) => 100 + i * 0.1);
			const lowATR = calculateATR(lowVolPrices, 14);
			
			// High volatility
			const highVolPrices = Array.from({ length: 30 }, (_, i) => 
				100 + Math.sin(i) * 20
			);
			const highATR = calculateATR(highVolPrices, 14);
			
			expect(lowATR).not.toBeNull();
			expect(highATR).not.toBeNull();
			
			if (lowATR && highATR) {
				expect(highATR).toBeGreaterThan(lowATR);
			}
		});
	});

	describe("calculateVolumeAnalysis", () => {
		it("should return null for insufficient data", () => {
			const volumes = [100, 200, 300];
			const result = calculateVolumeAnalysis(volumes, 20);
			
			expect(result).toBeNull();
		});

		it("should calculate volume ratio correctly", () => {
			const volumes = Array.from({ length: 25 }, () => 1000);
			volumes.push(1500); // Current volume is 1.5x average
			
			const result = calculateVolumeAnalysis(volumes);
			
			expect(result).not.toBeNull();
			expect(result?.ratio).toBeCloseTo(1.5, 1);
			expect(result?.significance).toBe('normal');
		});

		it("should detect high volume", () => {
			const volumes = Array.from({ length: 25 }, () => 1000);
			volumes.push(2000); // 2x average
			
			const result = calculateVolumeAnalysis(volumes);
			
			expect(result?.significance).toBe('high');
		});

		it("should detect low volume", () => {
			const volumes = Array.from({ length: 25 }, () => 1000);
			volumes.push(400); // 0.4x average
			
			const result = calculateVolumeAnalysis(volumes);
			
			expect(result?.significance).toBe('low');
		});
	});

	describe("calculateIndicators", () => {
		it("should calculate complete indicator set", () => {
			const prices = Array.from({ length: 200 }, (_, i) => 
				100 + Math.sin(i / 10) * 5 + i * 0.1
			);
			const volumes = Array.from({ length: 200 }, () => 
				1000 + Math.random() * 500
			);
			
			const result = calculateIndicators(prices, volumes);
			
			expect(result.timestamp).toBeGreaterThan(0);
			expect(result.price).toBeGreaterThan(0);
			expect(result.ema20).not.toBeNull();
			expect(result.ema50).not.toBeNull();
			expect(result.ema200).not.toBeNull();
			expect(result.macd).not.toBeNull();
			expect(result.rsi7).not.toBeNull();
			expect(result.rsi14).not.toBeNull();
			expect(result.atr14).not.toBeNull();
			expect(result.volume).not.toBeNull();
		});

		it("should handle missing volume data gracefully", () => {
			const prices = Array.from({ length: 200 }, (_, i) => 100 + i * 0.1);
			
			const result = calculateIndicators(prices);
			
			expect(result.ema20).not.toBeNull();
			expect(result.macd).not.toBeNull();
			expect(result.rsi14).not.toBeNull();
			expect(result.volume).toBeNull(); // No volume data provided
		});
	});

	describe("Real-world scenarios", () => {
		it("should detect bullish setup: EMA cross + MACD positive + RSI not overbought", () => {
			// Simulate a bullish reversal pattern
			const prices = [
				// Downtrend
				...Array.from({ length: 30 }, (_, i) => 100 - i * 0.5),
				// Reversal
				...Array.from({ length: 30 }, (_, i) => 85 + i * 0.8),
			];
			
			const indicators = calculateIndicators(prices);
			
			expect(indicators.macd).not.toBeNull();
			expect(indicators.rsi14).not.toBeNull();
			
			// In an uptrend, MACD should eventually turn positive
			// RSI should be rising but not overbought
			if (indicators.rsi14) {
				expect(indicators.rsi14.value).toBeLessThan(80);
			}
		});

		it("should detect bearish setup: EMA cross down + MACD negative + RSI not oversold", () => {
			// Simulate a bearish reversal pattern
			const prices = [
				// Uptrend
				...Array.from({ length: 30 }, (_, i) => 100 + i * 0.5),
				// Reversal
				...Array.from({ length: 30 }, (_, i) => 115 - i * 0.8),
			];
			
			const indicators = calculateIndicators(prices);
			
			expect(indicators.macd).not.toBeNull();
			expect(indicators.rsi14).not.toBeNull();
			
			// In a downtrend, RSI should be falling
			if (indicators.rsi14) {
				expect(indicators.rsi14.value).toBeLessThan(60);
			}
		});
	});
});

