import EventEmitter from "eventemitter3";
import WebSocket from "ws";
import { config } from "../lib/config";
import type { MarketQuote } from "../lib/types";
import { normalizeHyperliquidTimestamp } from "../lib/timestamp-utils";

export interface MarketDataEvents {
	quote: (quote: MarketQuote) => void;
	trades: (payload: unknown) => void;
	error: (error: Error) => void;
	reconnect: () => void;
	backpressure: (level: "low" | "medium" | "high") => void;
	subscription_change: (event: SubscriptionChangeEvent) => void;
}

/**
 * Subscription change event
 */
export interface SubscriptionChangeEvent {
	type: 'subscribe' | 'unsubscribe';
	subscription: string;
	coin?: string;
	timestamp: number;
}

/**
 * Subscription metrics for monitoring
 */
export interface SubscriptionMetrics {
	activeSubscriptions: Array<{
		type: string;
		coin?: string;
		subscribedAt: number;
	}>;
	messageRates: {
		quotes: number; // messages per second
		trades: number;
		total: number;
	};
	connectionHealth: {
		connected: boolean;
		lastMessageAt: number;
		reconnectAttempts: number;
		uptime: number; // milliseconds
	};
}

type Subscription = {
	type: string;
	coin?: string;
};

/**
 * Backpressure metrics for monitoring message queue health
 */
export interface BackpressureMetrics {
	queueLength: number;
	dropsLastSecond: number;
	lastResetMs: number;
}

export interface MarketDataClientOptions {
	drainIntervalMs?: number;
	drainBatchSize?: number;
	maxQueueLength?: number;
	heartbeatIntervalMs?: number;
	maxSilenceMs?: number;
	reconnectBaseDelayMs?: number;
	reconnectMaxDelayMs?: number;
	reconnectJitterPct?: number;
}

export class MarketDataClient extends EventEmitter<MarketDataEvents> {
	private ws: WebSocket | null = null;
	private reconnectTimeout: NodeJS.Timeout | null = null;
	private readonly subscriptions = new Set<string>();
	private readonly subscriptionMetadata = new Map<string, { type: string; coin?: string; subscribedAt: number }>();
	private isConnected = false;
	private connectionStartTime: number | null = null;
	private messageQueue: Array<{
		type: "quote" | "trades";
		data: unknown;
	}> = [];
	private isProcessingQueue = false;
	private maxQueueLength: number;
	private drainIntervalMs: number;
	private drainBatchSize: number;
	private drainTimer: NodeJS.Timeout | null = null;
	private dropsLastSecond = 0;
	private lastDropResetMs = Date.now();
	private heartbeatTimer: NodeJS.Timeout | null = null;
	private staleTimer: NodeJS.Timeout | null = null;
	private lastMessageAt = Date.now();
	private reconnectAttempts = 0;
	private readonly heartbeatIntervalMs: number;
	private readonly maxSilenceMs: number;
	private readonly reconnectBaseDelayMs: number;
	private readonly reconnectMaxDelayMs: number;
	private readonly reconnectJitterPct: number;
	// Message rate tracking
	private quoteCount = 0;
	private tradeCount = 0;
	private lastRateResetMs = Date.now();
	private messageRateIntervalMs = 1000; // 1 second window

	constructor(
		private readonly url: string = config.hyperliquidWsUrl,
		options: MarketDataClientOptions = {},
	) {
		super();
		this.drainIntervalMs = options.drainIntervalMs ?? 50;
		this.drainBatchSize = options.drainBatchSize ?? 50;
		this.maxQueueLength = options.maxQueueLength ?? 1000;
		this.heartbeatIntervalMs = options.heartbeatIntervalMs ?? 10_000;
		this.maxSilenceMs = options.maxSilenceMs ?? 20_000;
		this.reconnectBaseDelayMs = options.reconnectBaseDelayMs ?? 2_000;
		this.reconnectMaxDelayMs = options.reconnectMaxDelayMs ?? 30_000;
		this.reconnectJitterPct = options.reconnectJitterPct ?? 0.2;
	}

	connect() {
		if (this.ws) {
			return;
		}

		this.ws = new WebSocket(this.url);
		this.ws.on("open", () => {
			this.isConnected = true;
			this.reconnectAttempts = 0;
			this.connectionStartTime = Date.now();
			this.lastMessageAt = Date.now();
			this.flushSubscriptions();
			this.startHeartbeat();
			this.startQueueDrain();
		});
		this.ws.on("message", (raw) => this.handleMessage(raw.toString()));
		this.ws.on("error", (err) => this.emit("error", err as Error));
		this.ws.on("close", () => this.scheduleReconnect());
	}

	disconnect() {
		this.isConnected = false;
		this.reconnectAttempts = 0;
		if (this.reconnectTimeout) {
			clearTimeout(this.reconnectTimeout);
			this.reconnectTimeout = null;
		}
		if (this.drainTimer) {
			clearTimeout(this.drainTimer);
			this.drainTimer = null;
		}
		this.stopHeartbeat();
		this.ws?.close();
		this.ws = null;
	}

	private subscribe(subscription: Subscription) {
		const key = JSON.stringify(subscription);
		this.subscriptions.add(key);
		
		// Track metadata
		const timestamp = Date.now();
		this.subscriptionMetadata.set(key, {
			type: subscription.type,
			coin: subscription.coin,
			subscribedAt: timestamp,
		});
		
		// Emit subscription change event
		this.emit('subscription_change', {
			type: 'subscribe',
			subscription: key,
			coin: subscription.coin,
			timestamp,
		});
		
		if (this.isConnected) {
			this.send({ method: "subscribe", subscription });
		}
	}

	private unsubscribe(subscription: Subscription) {
		const key = JSON.stringify(subscription);
		if (!this.subscriptions.has(key)) {
			return;
		}
		
		this.subscriptions.delete(key);
		this.subscriptionMetadata.delete(key);
		
		// Emit subscription change event
		this.emit('subscription_change', {
			type: 'unsubscribe',
			subscription: key,
			coin: subscription.coin,
			timestamp: Date.now(),
		});
		
		if (this.isConnected) {
			this.send({ method: "unsubscribe", subscription });
		}
	}

	subscribeTrades(coin: string) {
		this.subscribe({ type: "trades", coin });
	}

	unsubscribeTrades(coin: string) {
		this.unsubscribe({ type: "trades", coin });
	}

	subscribeBbo(coin: string) {
		this.subscribe({ type: "bbo", coin });
	}

	unsubscribeBbo(coin: string) {
		this.unsubscribe({ type: "bbo", coin });
	}

	/**
	 * Get backpressure metrics for monitoring
	 */
	getBackpressureMetrics(): BackpressureMetrics {
		const now = Date.now();
		if (now - this.lastDropResetMs >= 1000) {
			this.dropsLastSecond = 0;
			this.lastDropResetMs = now;
		}
		return {
			queueLength: this.messageQueue.length,
			dropsLastSecond: this.dropsLastSecond,
			lastResetMs: this.lastDropResetMs,
		};
	}

	/**
	 * Get list of active subscriptions
	 */
	getActiveSubscriptions(): Array<{
		type: string;
		coin?: string;
		subscribedAt: number;
	}> {
		return Array.from(this.subscriptionMetadata.values());
	}

	/**
	 * Get comprehensive subscription metrics
	 */
	getSubscriptionMetrics(): SubscriptionMetrics {
		const now = Date.now();
		
		// Reset rate counters if needed
		if (now - this.lastRateResetMs >= this.messageRateIntervalMs) {
			this.quoteCount = 0;
			this.tradeCount = 0;
			this.lastRateResetMs = now;
		}
		
		// Calculate message rates per second
		const elapsedSeconds = (now - this.lastRateResetMs) / 1000 || 1;
		const quoteRate = this.quoteCount / elapsedSeconds;
		const tradeRate = this.tradeCount / elapsedSeconds;
		const totalRate = quoteRate + tradeRate;
		
		return {
			activeSubscriptions: this.getActiveSubscriptions(),
			messageRates: {
				quotes: quoteRate,
				trades: tradeRate,
				total: totalRate,
			},
			connectionHealth: {
				connected: this.isConnected,
				lastMessageAt: this.lastMessageAt,
				reconnectAttempts: this.reconnectAttempts,
				uptime: this.connectionStartTime 
					? now - this.connectionStartTime 
					: 0,
			},
		};
	}

	private flushSubscriptions() {
		for (const entry of this.subscriptions) {
			const subscription = JSON.parse(entry) as Subscription;
			this.send({ method: "subscribe", subscription });
		}
	}

	private send(payload: Record<string, unknown>) {
		if (this.ws && this.ws.readyState === WebSocket.OPEN) {
			this.ws.send(JSON.stringify(payload));
		}
	}

	private handleMessage(raw: string) {
		try {
			const parsed = JSON.parse(raw) as { channel?: string; data?: unknown };
			if (!parsed.channel) return;
			this.lastMessageAt = Date.now();

			// Check backpressure and emit events
			const queueLen = this.messageQueue.length;
			if (queueLen > 800) {
				this.emit("backpressure", "high");
			} else if (queueLen > 400) {
				this.emit("backpressure", "medium");
			} else if (queueLen > 0) {
				this.emit("backpressure", "low");
			}

			// Queue message for async processing and track rates
			if (parsed.channel === "bbo" || parsed.channel === "l2Book") {
				this.messageQueue.push({
					type: "quote",
					data: parsed.data,
				});
				this.quoteCount++;
			} else if (parsed.channel === "trades") {
				this.messageQueue.push({
					type: "trades",
					data: parsed.data,
				});
				this.tradeCount++;
			}

			// Drop messages if queue exceeds max
			if (this.messageQueue.length > this.maxQueueLength) {
				this.messageQueue.shift();
				this.dropsLastSecond++;
				console.warn(
					`Market data queue overflow, dropping oldest message (dropped: ${this.dropsLastSecond})`,
				);
			}
		} catch (error) {
			this.emit("error", error as Error);
		}
	}

	private startQueueDrain() {
		if (this.drainTimer) return;
		this.drainTimer = setInterval(() => {
			void this.drainQueue();
		}, this.drainIntervalMs);
	}

	private async drainQueue() {
		if (this.isProcessingQueue || this.messageQueue.length === 0) {
			return;
		}

		this.isProcessingQueue = true;
		try {
			// Process configured batch size per drain cycle
			const toProcess = Math.min(
				this.drainBatchSize,
				this.messageQueue.length,
			);
			for (let i = 0; i < toProcess; i++) {
				const message = this.messageQueue.shift();
				if (!message) break;

				try {
					if (message.type === "quote") {
						this.processQuote(message.data);
					} else {
						this.emit("trades", message.data);
					}
				} catch (err) {
					console.error("Error processing market data message:", err);
				}
			}
		} finally {
			this.isProcessingQueue = false;
		}
	}

	private processQuote(parsed: unknown) {
		const data = parsed as {
			coin: string;
			bid?: number | null;
			ask?: number | null;
			time: number;
			bbo?: [
				{ px: string; sz: string; n: number } | null,
				{ px: string; sz: string; n: number } | null,
			];
		};
		if (!data) return;

		const { coin, time, bbo } = data;
		let { bid, ask } = data;

		if (bbo) {
			const [bidLevel, askLevel] = bbo;
			bid = bidLevel ? Number(bidLevel.px) : null;
			ask = askLevel ? Number(askLevel.px) : null;
		}

		// Normalize timestamp to milliseconds
		const normalizedTime = normalizeHyperliquidTimestamp(time);

		const quote: MarketQuote = {
			coin,
			bid: typeof bid === "number" ? bid : null,
			ask: typeof ask === "number" ? ask : null,
			last: null,
			spreadBps:
				bid !== null &&
				bid !== undefined &&
				ask !== null &&
				ask !== undefined
					? ((ask - bid) / ((ask + bid) / 2)) * 10_000
					: null,
			updatedAt: normalizedTime,
		};
		this.emit("quote", quote);
	}

	private scheduleReconnect() {
		this.isConnected = false;
		this.stopHeartbeat();
		if (this.reconnectTimeout) {
			return;
		}
		const attempt = this.reconnectAttempts++;
		const exponentialDelay =
			this.reconnectBaseDelayMs * Math.pow(2, attempt);
		const cappedDelay = Math.min(this.reconnectMaxDelayMs, exponentialDelay);
		const jitterRange = cappedDelay * this.reconnectJitterPct;
		const jitter =
			jitterRange === 0
				? 0
				: (Math.random() * 2 - 1) * jitterRange;
		const delay = Math.max(
			this.reconnectBaseDelayMs,
			Math.min(this.reconnectMaxDelayMs, cappedDelay + jitter),
		);

		this.reconnectTimeout = setTimeout(() => {
			this.reconnectTimeout = null;
			this.ws = null;
			this.emit("reconnect");
			this.connect();
		}, delay);
	}

	configureDrain(options: {
		intervalMs?: number;
		batchSize?: number;
		maxQueueLength?: number;
	}) {
		if (options.intervalMs !== undefined) {
			this.drainIntervalMs = options.intervalMs;
			if (this.drainTimer) {
				clearInterval(this.drainTimer);
				this.drainTimer = null;
				this.startQueueDrain();
			}
		}
		if (options.batchSize !== undefined) {
			this.drainBatchSize = options.batchSize;
		}
		if (options.maxQueueLength !== undefined) {
			this.maxQueueLength = options.maxQueueLength;
		}
	}

	private startHeartbeat() {
		this.stopHeartbeat();
		if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;

		this.lastMessageAt = Date.now();
		if (this.heartbeatIntervalMs > 0) {
			this.heartbeatTimer = setInterval(() => {
				if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
				try {
					this.ws.send(JSON.stringify({ method: "ping" }));
				} catch (error) {
					this.emit(
						"error",
						new Error(
							`Heartbeat send failed: ${(error as Error)?.message ?? error}`,
						),
					);
				}
			}, this.heartbeatIntervalMs);
		}

		if (this.maxSilenceMs > 0) {
			const checkInterval = Math.min(this.maxSilenceMs / 2, 5_000);
			this.staleTimer = setInterval(() => {
				const silence = Date.now() - this.lastMessageAt;
				if (silence > this.maxSilenceMs) {
					console.warn(
						`Market data heartbeat timed out after ${silence}ms, forcing reconnect`,
					);
					this.forceReconnect();
				}
			}, checkInterval);
		}
	}

	private stopHeartbeat() {
		if (this.heartbeatTimer) {
			clearInterval(this.heartbeatTimer);
			this.heartbeatTimer = null;
		}
		if (this.staleTimer) {
			clearInterval(this.staleTimer);
			this.staleTimer = null;
		}
	}

	private forceReconnect() {
		if (!this.ws) {
			this.scheduleReconnect();
			return;
		}
		try {
			this.ws.close();
		} catch (error) {
			this.emit(
				"error",
				new Error(
					`Failed to close WebSocket during reconnect: ${
						(error as Error)?.message ?? error
					}`,
				),
			);
		}
	}
}
