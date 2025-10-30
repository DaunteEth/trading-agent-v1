import { getPortfolioState, executePaperTrade } from "./executor";
import { marketState } from "../market-data";
import type { StrategySnapshot } from "../lib/types";

const EPSILON = 1e-8;
const CHECK_INTERVAL_MS = 1_500; // Check every 1.5 seconds

let monitorInterval: NodeJS.Timeout | null = null;
let isMonitoring = false;

/**
 * Stop Loss Monitor Service
 * 
 * Continuously monitors open positions and checks if stop loss or take profit
 * prices have been hit. Automatically closes positions when triggers are activated.
 */
export class StopLossMonitor {
	private interval: NodeJS.Timeout | null = null;
	private readonly checkIntervalMs: number;

	constructor(checkIntervalMs: number = CHECK_INTERVAL_MS) {
		this.checkIntervalMs = checkIntervalMs;
	}

	/**
	 * Start monitoring positions for stop loss/take profit triggers
	 */
	start(): void {
		if (this.interval) {
			return; // Already running
		}

		console.log(`[StopLossMonitor] Starting monitor (check interval: ${this.checkIntervalMs}ms)`);
		isMonitoring = true;
		
		// Initial check
		void this.checkPositions();
		
		// Schedule periodic checks
		this.interval = setInterval(async () => {
			await this.checkPositions();
		}, this.checkIntervalMs);
		
		monitorInterval = this.interval;
	}

	/**
	 * Stop monitoring
	 */
	stop(): void {
		if (this.interval) {
			clearInterval(this.interval);
			this.interval = null;
			monitorInterval = null;
			isMonitoring = false;
			console.log("[StopLossMonitor] Stopped");
		}
	}

	/**
	 * Check all open positions for stop loss/take profit triggers
	 */
	private async checkPositions(): Promise<void> {
		const portfolio = getPortfolioState();
		
		for (const [coin, position] of Object.entries(portfolio.positions)) {
			if (position.size <= EPSILON) continue;
			
			// Skip if no stop/target prices set
			if (position.stopPrice === undefined && position.targetPrice === undefined) {
				continue;
			}

			const quote = marketState.getQuote(coin);
			if (!quote) {
				continue; // No market data available
			}

			// Use mid price (average of bid/ask) or last price
			const currentPrice = 
				quote.bid && quote.ask
					? (quote.bid + quote.ask) / 2
					: quote.last ?? position.avgEntryPrice;

			if (currentPrice <= 0) {
				continue; // Invalid price
			}

			// For long positions: check if price fell below stop or rose above target
			// Note: Current implementation only supports long positions
			const stopPrice = position.stopPrice;
			const targetPrice = position.targetPrice;
			let shouldClose = false;
			let reason = "";

			if (stopPrice !== undefined && currentPrice <= stopPrice) {
				shouldClose = true;
				reason = `Stop loss triggered at ${currentPrice.toFixed(2)} (stop: ${stopPrice.toFixed(2)})`;
			} else if (targetPrice !== undefined && currentPrice >= targetPrice) {
				shouldClose = true;
				reason = `Take profit triggered at ${currentPrice.toFixed(2)} (target: ${targetPrice.toFixed(2)})`;
			}

			if (shouldClose) {
				console.log(`[StopLossMonitor] ${coin}: ${reason}`);
				await this.executeAutoClose(coin, position.size, currentPrice, reason);
			}
		}
	}

	/**
	 * Execute automatic position close due to stop loss/take profit
	 */
	private async executeAutoClose(
		coin: string,
		size: number,
		price: number,
		reason: string,
	): Promise<void> {
		try {
			// Get current position to extract original stop/target
			const portfolio = getPortfolioState();
			const position = portfolio.positions[coin];
			
			if (!position) {
				console.warn(`[StopLossMonitor] Position for ${coin} not found`);
				return;
			}
			
			const equity = portfolio.equity ?? 0;
			const openRiskFraction = equity > 0 ? (portfolio.openRisk ?? 0) / equity : null;
			
			// Create filters snapshot preserving original stop/target context
			const filters: StrategySnapshot = {
				signal: "SELL",
				momentumShort: 0,
				momentumLong: 0,
				momentumScore: 0,
				rawConfidence: 1,
				volatility: 0,
				priceChangePct: ((price - position.avgEntryPrice) / position.avgEntryPrice) * 100,
				confidence: 100,
				cooldownActive: false,
				notes: reason,
				targetPositionSize: 0,
				historySamples: 0,
				historyDurationSec: 0,
				lastPrice: price,
				supportLevel: position.stopPrice ?? null,
				resistanceLevel: position.targetPrice ?? null,
				stopPrice: position.stopPrice ?? null,
				targetPrice: position.targetPrice ?? null,
				riskRewardRatio: null,
				openRiskFraction,
				riskRewardGate: false,
				openRiskGate: false,
				volatilityGate: false,
				historyGate: false,
				momentumGate: false,
				momentumShortThreshold: 0,
				momentumLongThreshold: 0,
			};
			
			const request = {
				coin,
				side: "sell" as const,
				size,
				price,
				latencyMs: 0,
				rationale: `[AUTO-CLOSE] ${reason}`,
				filters,
				cadence: "monitor" as const,
			};
			
			const result = await executePaperTrade(request);
			
			if (result.success) {
				console.log(`[StopLossMonitor] ${coin}: Closed ${size} units at ${price} - ${reason}`);
			} else {
				console.error(`[StopLossMonitor] ${coin}: Failed to close position - ${result.message}`);
			}
		} catch (error) {
			console.error(`[StopLossMonitor] Error executing auto-close for ${coin}:`, error);
		}
	}

	/**
	 * Check if monitor is currently running
	 */
	isRunning(): boolean {
		return isMonitoring && this.interval !== null;
	}
}

// Singleton instance
let monitorInstance: StopLossMonitor | null = null;

export function getStopLossMonitor(): StopLossMonitor {
	if (!monitorInstance) {
		monitorInstance = new StopLossMonitor();
	}
	return monitorInstance;
}

