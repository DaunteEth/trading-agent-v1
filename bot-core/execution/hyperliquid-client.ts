import crypto from "node:crypto";
import { config } from "../lib/config";
import type { TradeSide, PortfolioState } from "../lib/types";

export interface OrderRequest {
	coin: string;
	side: TradeSide;
	size: number;
	limitPrice?: number; // Optional limit price; market if not provided
	isSandbox?: boolean;
}

export interface OrderResponse {
	status: string;
	response?: {
		type: string;
		data?: {
			statuses?: Array<{ filled: number; resting: number }>;
		};
	};
	error?: string;
}

export interface PortfolioData {
	marginSummary: {
		accountValue: number;
		totalNotionalUsd: number;
		totalRawUsd: number;
	};
	assetPositions: Array<{
		positionValue: number;
		position: {
			coin: string;
			szi: string;
			leverage: {
				type: string;
				value: number;
			};
			marginUsed: string;
		};
	}>;
}

/**
 * Hyperliquid execution client for real trading on testnet
 * Handles order placement, cancellation, position tracking, and backpressure.
 */
export class HyperliquidExecutor {
	private readonly privateKey: string;
	private readonly walletAddress: string;
	private readonly restUrl: string;
	private readonly pendingOrders = new Map<string, number>(); // coin -> order timestamp
	private readonly orderBackoff = new Map<string, number>(); // coin -> next retry time
	private requestsThisSecond = 0;
	private lastResetMs = Date.now();
	private readonly maxRequestsPerSecond = 10; // Hyperliquid rate limit
	private readonly backoffMs = 2000;

	constructor() {
		if (!config.hyperliquid.privateKey || !config.hyperliquid.walletAddress) {
			throw new Error(
				"HYPERLIQUID_PRIVATE_KEY and HYPERLIQUID_WALLET_ADDRESS are required",
			);
		}
		this.privateKey = config.hyperliquid.privateKey;
		this.walletAddress = config.hyperliquid.walletAddress;
		this.restUrl = config.hyperliquidRestUrl;
	}

	/**
	 * Execute a market or limit order with backpressure handling
	 */
	async placeOrder(order: OrderRequest): Promise<OrderResponse> {
		const now = Date.now();

		// Reset rate limit counter if needed
		if (now - this.lastResetMs >= 1000) {
			this.requestsThisSecond = 0;
			this.lastResetMs = now;
		}

		// Check backoff for this coin
		const backoffUntil = this.orderBackoff.get(order.coin);
		if (backoffUntil && now < backoffUntil) {
			const waitMs = backoffUntil - now;
			console.warn(`Order backoff for ${order.coin}, waiting ${waitMs}ms`);
			await this.delay(waitMs);
		}

		// Apply rate limiting
		if (this.requestsThisSecond >= this.maxRequestsPerSecond) {
			const waitMs = 1000 - (now - this.lastResetMs);
			console.warn(
				`Rate limit approaching, backing off ${waitMs}ms for ${order.coin}`,
			);
			await this.delay(waitMs);
			this.requestsThisSecond = 0;
			this.lastResetMs = Date.now();
		}

		this.requestsThisSecond++;

		try {
			const action = {
				type: "order",
				orders: [
					{
						a: this.coinToAssetIndex(order.coin),
						b: order.side === "buy" ? 1 : 0,
						p: order.limitPrice ?? 0, // 0 for market orders
						s: order.size,
						r: order.limitPrice ? false : true, // reduce only if market
						t: {
							type: order.limitPrice ? "Limit" : "Market",
							triggerPx: null,
						},
					},
				],
			};

			const signature = this.signRequest(action);
			const response = (await this.postRequest("/order", {
				action,
				nonce: Date.now(),
				signature,
				vaultAddress: this.walletAddress,
			})) as OrderResponse;

			if (response.status === "ok") {
				this.pendingOrders.set(order.coin, now);
				this.orderBackoff.delete(order.coin); // Clear backoff on success
				console.log(`Order placed: ${order.side} ${order.size} ${order.coin}`);
			} else {
				// Apply backoff on failure
				this.orderBackoff.set(order.coin, now + this.backoffMs);
				console.warn(
					`Order failed for ${order.coin}: ${response.error || "unknown error"}`,
				);
			}

			return response;
		} catch (error) {
			this.orderBackoff.set(order.coin, now + this.backoffMs);
			throw new Error(`Failed to place order for ${order.coin}: ${error}`);
		}
	}

	/**
	 * Fetch current portfolio state
	 */
	async getPortfolioState(): Promise<PortfolioState> {
		try {
			const data = (await this.postRequest("/info", {
				user: this.walletAddress,
				type: "marginSummary",
			})) as PortfolioData;

			const positions: Record<string, PortfolioState["positions"][string]> = {};
			let totalNotional = 0;
			const markPrices: Record<string, number> = {};

			for (const asset of data.assetPositions) {
				const { coin, szi } = asset.position;
				const size = parseFloat(szi);
				const posValue =
					typeof asset.positionValue === "string"
						? parseFloat(asset.positionValue)
						: asset.positionValue;
				const notional = Math.abs(size * posValue);

				if (size !== 0) {
					positions[coin] = {
						size,
						avgEntryPrice: posValue,
						lots: [
							{
								size: Math.abs(size),
								price: posValue,
								openedAt: Date.now(),
							},
						],
					};
					totalNotional += notional;
					markPrices[coin] = posValue;
				}
			}

			const accountValue = data.marginSummary.accountValue;
			// Simplified realized P&L calculation
			const usedMargin = parseFloat(
				data.assetPositions
					.reduce(
						(sum, a) => sum + parseFloat(a.position.marginUsed),
						0,
					)
					.toFixed(2),
			);

			return {
				balance: accountValue - usedMargin,
				positions,
				updatedAt: Date.now(),
				realizedPnl: 0, // Would need historical tracking
				markPrices,
				openRisk: totalNotional,
				equity: accountValue,
			};
		} catch (error) {
			throw new Error(`Failed to fetch portfolio state: ${error}`);
		}
	}

	/**
	 * Cancel an open order
	 */
	async cancelOrder(coin: string, orderId: string): Promise<void> {
		try {
			const action = {
				type: "cancelOrder",
				cancels: [
					{
						a: this.coinToAssetIndex(coin),
						o: orderId,
					},
				],
			};

			const signature = this.signRequest(action);
			await this.postRequest("/order", {
				action,
				nonce: Date.now(),
				signature,
				vaultAddress: this.walletAddress,
			});

			console.log(`Cancelled order ${orderId} for ${coin}`);
		} catch (error) {
			console.error(`Failed to cancel order: ${error}`);
		}
	}

	// ========== Private Helpers ==========

	private coinToAssetIndex(coin: string): number {
		// Hyperliquid uses numeric asset indices; map common coins
		const indices: Record<string, number> = {
			BTC: 0,
			ETH: 1,
			SOL: 2,
			ARB: 3,
			OP: 4,
			AVAX: 5,
			MATIC: 6,
			APT: 7,
			SUI: 8,
			DOGE: 9,
		};
		return indices[coin] ?? 0;
	}

	private signRequest(action: unknown): string {
		const actionStr = JSON.stringify(action);
		// For Hyperliquid testnet, we sign the action JSON directly
		// Using SHA256 hash of the JSON as the message
		const hash = crypto.createHash("sha256").update(actionStr).digest();

		// Simple HMAC signing for testnet (production may require different signing)
		const signature = crypto
			.createHmac("sha256", Buffer.from(this.privateKey.slice(2), "hex"))
			.update(hash)
			.digest("hex");

		return signature;
	}

	private async postRequest(
		path: string,
		data: unknown,
	): Promise<unknown> {
		const response = await fetch(`${this.restUrl}${path}`, {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify(data),
		});

		if (!response.ok) {
			throw new Error(`HTTP ${response.status}: ${await response.text()}`);
		}

		return response.json();
	}

	private delay(ms: number): Promise<void> {
		return new Promise((resolve) => setTimeout(resolve, ms));
	}
}
