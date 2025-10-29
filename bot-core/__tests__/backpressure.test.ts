import {
	describe,
	it,
	expect,
	beforeEach,
	afterEach,
	beforeAll,
	vi,
} from "vitest";
import EventEmitter from "eventemitter3";

/** 
 * Mock WebSocket for testing
 */
class MockWebSocket extends EventEmitter {
	readyState = 1; // OPEN
	close = vi.fn();
	send = vi.fn();

	constructor() {
		super();
		mockWsInstances.push(this);
	}

	simulateMessage(message: string) {
		setImmediate(() => {
			this.emit("message", message);
		});
	}

	simulateMessages(count: number, message: string) {
		for (let i = 0; i < count; i++) {
			this.simulateMessage(message);
		}
	}
}

const mockWsInstances: MockWebSocket[] = [];

const flushAsync = () => new Promise<void>((resolve) => setImmediate(resolve));

vi.mock("ws", () => ({
	__esModule: true,
	default: MockWebSocket,
}));

type MarketDataClientCtor = typeof import("../market-data/client").MarketDataClient;
let MarketDataClientCtor: MarketDataClientCtor;

type MarketDataClientInstance = InstanceType<MarketDataClientCtor>;

beforeAll(() => {
	process.env.OPENAI_API_KEY ??= "test-key";
	process.env.CONVEX_URL ??= "https://example.convex.cloud";
	process.env.CONVEX_DEPLOYMENT ??= "test:local";
	process.env.HYPERLIQUID_WS_URL ??= "ws://local-test";
	return import("../market-data/client").then((mod) => {
		MarketDataClientCtor = mod.MarketDataClient;
	});
});

describe("Market Data Client - Backpressure Handling", () => {
	let client: MarketDataClientInstance;
	let mockWs: MockWebSocket;

	beforeEach(() => {
		mockWsInstances.length = 0;
		client = new MarketDataClientCtor();
		client.connect();
		mockWs = mockWsInstances[mockWsInstances.length - 1]!;
		mockWs.emit("open");
	});

	afterEach(() => {
		client?.disconnect?.();
	});

	it("should queue messages without dropping under normal load", async () => {
		let quotesReceived = 0;
		client.on("quote", () => {
			quotesReceived++;
		});

		// Send 50 messages
		const message = JSON.stringify({
			channel: "bbo",
			data: {
				coin: "ETH",
				bid: 2000,
				ask: 2001,
				time: Date.now(),
			},
		});

	mockWs.simulateMessages(50, message);

	await flushAsync();

	// Wait for processing
	await new Promise((resolve) => setTimeout(resolve, 200));

		expect(quotesReceived).toBe(50);
		const metrics = client.getBackpressureMetrics();
		expect(metrics.dropsLastSecond).toBe(0);
	});

	it("should emit backpressure events at medium threshold", async () => {
		const backpressureEvents: Array<"low" | "medium" | "high"> = [];
		client.on("backpressure", (level) => {
			backpressureEvents.push(level);
		});

		// Send enough messages to trigger medium backpressure (> 400 queued)
		const message = JSON.stringify({
			channel: "bbo",
			data: {
				coin: "ETH",
				bid: 2000,
				ask: 2001,
				time: Date.now(),
			},
		});

	mockWs.simulateMessages(500, message);

	await flushAsync();

	// Check immediately (before drain)
	expect(backpressureEvents).toContain("medium");
	});

	it("should emit backpressure events at high threshold", async () => {
		const backpressureEvents: Array<"low" | "medium" | "high"> = [];
		client.on("backpressure", (level) => {
			backpressureEvents.push(level);
		});

		// Send enough messages to trigger high backpressure (> 800 queued)
		const message = JSON.stringify({
			channel: "bbo",
			data: {
				coin: "ETH",
				bid: 2000,
				ask: 2001,
				time: Date.now(),
			},
		});

	mockWs.simulateMessages(900, message);

	await flushAsync();

	// Check immediately
	expect(backpressureEvents).toContain("high");
	});

	it("should drop oldest messages when queue exceeds maxQueueLength", async () => {
		let quotesReceived = 0;
		client.on("quote", () => {
			quotesReceived++;
		});

		// Pause drain by disabling processing
		(client as any).isProcessingQueue = true;

		// Send more messages than max queue (1000)
		const message = JSON.stringify({
			channel: "bbo",
			data: {
				coin: "ETH",
				bid: 2000,
				ask: 2001,
				time: Date.now(),
			},
		});

	mockWs.simulateMessages(1100, message);

	await flushAsync();

	// Check metrics immediately
	const metrics = client.getBackpressureMetrics();

		// Should have dropped at least 100 messages
		expect(metrics.dropsLastSecond).toBeGreaterThanOrEqual(100);
	});

	it("should recover from backpressure after processing", async () => {
		let quotesReceived = 0;
		client.on("quote", () => {
			quotesReceived++;
		});

		const message = JSON.stringify({
			channel: "bbo",
			data: {
				coin: "ETH",
				bid: 2000,
				ask: 2001,
				time: Date.now(),
			},
		});

	// Send burst of 800 messages
	mockWs.simulateMessages(800, message);

	await flushAsync();

	// Wait for drain cycles
	await new Promise((resolve) => setTimeout(resolve, 1000));

		// Metrics should show queue drained
		const metrics = client.getBackpressureMetrics();
		expect(metrics.queueLength).toBeLessThan(100);
		expect(quotesReceived).toBeGreaterThan(700);
	});

	it("should process trades and quotes together", async () => {
		let quotesReceived = 0;
		let tradesReceived = 0;

		client.on("quote", () => {
			quotesReceived++;
		});
		client.on("trades", () => {
			tradesReceived++;
		});

		const quoteMsg = JSON.stringify({
			channel: "bbo",
			data: { coin: "ETH", bid: 2000, ask: 2001, time: Date.now() },
		});

		const tradeMsg = JSON.stringify({
			channel: "trades",
			data: [
				{ coin: "ETH", px: 2000.5, sz: 1.5, time: Date.now() },
			],
		});

		// Interleave quotes and trades
		for (let i = 0; i < 10; i++) {
			mockWs.simulateMessage(quoteMsg);
			mockWs.simulateMessage(tradeMsg);
		}

		await new Promise((resolve) => setTimeout(resolve, 200));

		expect(quotesReceived).toBe(10);
		expect(tradesReceived).toBe(10);
	});

	it("should track drops per second correctly", async () => {
		(client as any).isProcessingQueue = true;

		const message = JSON.stringify({
			channel: "bbo",
			data: { coin: "ETH", bid: 2000, ask: 2001, time: Date.now() },
		});

	mockWs.simulateMessages(1100, message);

	await flushAsync();

	const metrics1 = client.getBackpressureMetrics();
		expect(metrics1.dropsLastSecond).toBeGreaterThan(0);

		// Wait for second boundary
		const waitMs = 1100 - (Date.now() - metrics1.lastResetMs);
		await new Promise((resolve) => setTimeout(resolve, waitMs + 50));

		// Drops should reset
		const metrics2 = client.getBackpressureMetrics();
		expect(metrics2.dropsLastSecond).toBe(0);
	});
});
