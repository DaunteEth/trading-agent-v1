/**
 * Historical Data Recorder
 * 
 * Records OHLCV candles to Convex for backtesting purposes.
 * Batches writes every 100 candles to reduce mutation overhead.
 * Auto-cleanup old data (>30 days).
 */

import { api } from "../../convex/_generated/api";
import { getConvexClient } from "../lib/convex-client";
import type { Candle, Timeframe } from "../market-data/state";

const BATCH_SIZE = 100; // Batch writes every 100 candles
const CLEANUP_THRESHOLD_MS = 30 * 24 * 60 * 60 * 1000; // 30 days

interface PendingCandle {
	coin: string;
	timeframe: Timeframe;
	candle: Candle;
}

class HistoricalRecorder {
	private pendingCandles: PendingCandle[] = [];
	private lastFlushMs = 0;
	private flushIntervalMs = 10_000; // Flush every 10 seconds even if batch not full
	private isFlushing = false;
	private consecutiveErrors = 0;
	private maxConsecutiveErrors = 5;
	private lastErrorTs = 0;

	/**
	 * Record a candle for historical storage
	 */
	recordCandle(coin: string, timeframe: Timeframe, candle: Candle): void {
		this.pendingCandles.push({ coin, timeframe, candle });

		// Flush if batch is full
		if (this.pendingCandles.length >= BATCH_SIZE) {
			this.flush().catch((error) => {
				console.error("[HistoricalRecorder] Error flushing batch:", error);
			});
		}
	}

	/**
	 * Flush pending candles to Convex
	 */
	async flush(): Promise<void> {
		if (this.isFlushing || this.pendingCandles.length === 0) {
			return;
		}

		this.isFlushing = true;
		const now = Date.now();
		let toFlush: PendingCandle[] = [];

		try {
			// Check if we need periodic flush (even if batch not full)
			const shouldFlushByTime = now - this.lastFlushMs >= this.flushIntervalMs;
			if (!shouldFlushByTime && this.pendingCandles.length < BATCH_SIZE) {
				this.isFlushing = false;
				return;
			}

			toFlush = [...this.pendingCandles];
			this.pendingCandles = [];
			this.lastFlushMs = now;

			const convex = getConvexClient();
			await convex.mutation(api.dataCollection.storeCandles.storeCandles, {
				candles: toFlush.map(({ coin, timeframe, candle }) => ({
					coin,
					timeframe,
					timestamp: candle.timestamp,
					open: candle.open,
					high: candle.high,
					low: candle.low,
					close: candle.close,
					volume: candle.volume,
				})),
			});

			// Reset error counter on success
			this.consecutiveErrors = 0;
			console.log(`[HistoricalRecorder] Flushed ${toFlush.length} candles to Convex`);
		} catch (error) {
			this.consecutiveErrors++;
			this.lastErrorTs = Date.now();
			
			// Restore candles on error so they can be retried (up to max errors)
			if (toFlush.length > 0) {
				if (this.consecutiveErrors < this.maxConsecutiveErrors) {
					this.pendingCandles.unshift(...toFlush);
					console.error(`[HistoricalRecorder] Failed to flush candles (attempt ${this.consecutiveErrors}/${this.maxConsecutiveErrors}):`, error);
				} else {
					// Too many errors - drop candles to prevent memory leak
					console.error(`[HistoricalRecorder] Too many consecutive errors (${this.consecutiveErrors}) - dropping ${toFlush.length} candles to prevent memory leak`);
					console.error("[HistoricalRecorder] Last error:", error);
				}
			}
			
			// Don't throw - allow system to continue even if historical recording fails
		} finally {
			this.isFlushing = false;
		}
	}

	/**
	 * Periodic cleanup of old data (>30 days)
	 */
	async cleanupOldData(): Promise<void> {
		try {
			const cutoffTs = Date.now() - CLEANUP_THRESHOLD_MS;
			const convex = getConvexClient();
			const result = await convex.mutation(api.dataCollection.cleanupOldCandles.cleanupOldCandles, {
				cutoffTimestamp: cutoffTs,
			});
			console.log(`[HistoricalRecorder] Cleaned up ${result.deleted ?? 0} candles older than ${new Date(cutoffTs).toISOString()}`);
		} catch (error) {
			// Don't log errors during cleanup - it's non-critical
			console.debug("[HistoricalRecorder] Cleanup failed (non-critical):", error);
		}
	}
	
	/**
	 * Get recorder health status
	 */
	getHealthStatus(): { healthy: boolean; pendingCount: number; consecutiveErrors: number; lastErrorAge: number } {
		return {
			healthy: this.consecutiveErrors < this.maxConsecutiveErrors,
			pendingCount: this.pendingCandles.length,
			consecutiveErrors: this.consecutiveErrors,
			lastErrorAge: this.lastErrorTs > 0 ? Date.now() - this.lastErrorTs : 0,
		};
	}

	/**
	 * Start periodic flush and cleanup timers
	 */
	start(): void {
		// Flush every 10 seconds
		setInterval(() => {
			this.flush().catch((error) => {
				console.error("[HistoricalRecorder] Periodic flush error:", error);
			});
		}, this.flushIntervalMs);

		// Cleanup old data every hour
		setInterval(() => {
			this.cleanupOldData().catch((error) => {
				console.error("[HistoricalRecorder] Periodic cleanup error:", error);
			});
		}, 60 * 60 * 1000);

		console.log("[HistoricalRecorder] Started periodic flush and cleanup timers");
	}

	/**
	 * Flush all pending candles (call on shutdown)
	 */
	async shutdown(): Promise<void> {
		await this.flush();
		console.log("[HistoricalRecorder] Shutdown complete");
	}
}

// Singleton instance
export const historicalRecorder = new HistoricalRecorder();

