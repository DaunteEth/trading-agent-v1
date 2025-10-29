import { EventEmitter } from "node:events";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mockWsInstances: MockWebSocket[] = [];
const envVars = {
	OPENAI_API_KEY: "test",
	CONVEX_URL: "https://example.convex.cloud",
	CONVEX_DEPLOYMENT: "dev",
	HYPERLIQUID_WS_URL: "ws://test",
};

class MockWebSocket extends EventEmitter {
	static OPEN = 1;
	readyState = MockWebSocket.OPEN;
	send = vi.fn();
	close = vi.fn();

	constructor(public readonly url: string) {
		super();
		mockWsInstances.push(this);
	}
}

vi.mock("ws", () => ({
	__esModule: true,
	default: MockWebSocket,
}));

beforeEach(() => {
	vi.resetModules();
	Object.assign(process.env, envVars);
	mockWsInstances.length = 0;
});

afterEach(() => {
	vi.useRealTimers();
	vi.clearAllMocks();
});

describe("MarketDataClient", () => {
	it("flushes subscriptions on open and resubscribes after reconnect", async () => {
		const { MarketDataClient } = await import("../market-data/client");
		vi.useFakeTimers();

		const client = new MarketDataClient("ws://test", {
			reconnectBaseDelayMs: 200,
			reconnectMaxDelayMs: 200,
			reconnectJitterPct: 0,
		});
		client.subscribeTrades("ETH");
		client.connect();

		const first = mockWsInstances[0];
		expect(first).toBeDefined();

		first.emit("open");
		expect(first.send).toHaveBeenCalledWith(
			JSON.stringify({
				method: "subscribe",
				subscription: { type: "trades", coin: "ETH" },
			}),
		);

		const quoteSpy = vi.fn();
		client.on("quote", quoteSpy);

	first.emit(
		"message",
		JSON.stringify({
			channel: "bbo",
			data: { coin: "ETH", bid: 1000, ask: 1001, time: 123456 },
		}),
	);

	await vi.runOnlyPendingTimersAsync();

	expect(quoteSpy).toHaveBeenCalledWith(
		expect.objectContaining({
			coin: "ETH",
			bid: 1000,
			ask: 1001,
				updatedAt: 123456,
			}),
		);

		first.emit("close");
		await vi.advanceTimersByTimeAsync(220);

		const second = mockWsInstances[1];
		expect(second).toBeDefined();

		second.emit("open");
		expect(second.send).toHaveBeenCalledWith(
			JSON.stringify({
				method: "subscribe",
				subscription: { type: "trades", coin: "ETH" },
			}),
		);
	});

	it("forces reconnect when heartbeat silence exceeds threshold", async () => {
		const { MarketDataClient } = await import("../market-data/client");
		vi.useFakeTimers();

		const client = new MarketDataClient("ws://test", {
			heartbeatIntervalMs: 1_000,
			maxSilenceMs: 1_500,
			reconnectBaseDelayMs: 0,
			reconnectMaxDelayMs: 0,
			reconnectJitterPct: 0,
		});
		client.connect();
		const socket = mockWsInstances[0];
		socket.emit("open");

		expect(socket.close).not.toHaveBeenCalled();
		await vi.advanceTimersByTimeAsync(2_300);
		expect(socket.close).toHaveBeenCalledTimes(1);

		client.disconnect();
	});

	it("updates drain configuration dynamically", async () => {
		const { MarketDataClient } = await import("../market-data/client");
		const client = new MarketDataClient("ws://test", {
			drainIntervalMs: 100,
			drainBatchSize: 25,
			maxQueueLength: 500,
		});

		client.configureDrain({
			intervalMs: 20,
			batchSize: 5,
			maxQueueLength: 200,
		});

		expect((client as any).drainIntervalMs).toBe(20);
		expect((client as any).drainBatchSize).toBe(5);
		expect((client as any).maxQueueLength).toBe(200);

		client.disconnect();
	});
});
