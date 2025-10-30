import { EventEmitter } from "node:events";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { TickerRegistry, TickerState } from "../lib/tickers";

const mockListeners: Record<string, Array<(payload: any) => void>> = {};
const mockMetrics = {
	queueLength: 0,
	dropsLastSecond: 0,
	lastResetMs: Date.now(),
};

const mockMarketState = {
	updateQuote: vi.fn(),
	pushTrade: vi.fn(),
	getQuote: vi.fn(() => ({
		coin: "ETH",
		bid: 1000,
		ask: 1001,
		updatedAt: Date.now(),
	})),
	getPrices: vi.fn(() => [999, 1000, 1001, 1002]),
};

const mockMarketClient = {
	on: vi.fn((event: string, cb: (payload: unknown) => void) => {
		mockListeners[event] ??= [];
		mockListeners[event].push(cb);
	}),
	disconnect: vi.fn(),
	configureDrain: vi.fn(),
	getBackpressureMetrics: vi.fn(() => ({ ...mockMetrics })),
};

class StubTickerRegistry extends EventEmitter {
	private readonly tickers: TickerState[];

	constructor(tickers: TickerState[]) {
		super();
		this.tickers = tickers;
	}

	getTickers(): TickerState[] {
		return this.tickers.map((ticker) => ({
			...ticker,
			aliases: ticker.aliases ? [...ticker.aliases] : undefined,
			tags: ticker.tags ? [...ticker.tags] : undefined,
		}));
	}

	getActiveTickers(): TickerState[] {
		return this.getTickers().filter(
			(ticker) => ticker.active && ticker.listed && ticker.allowTrading,
		);
	}

	async setActive(symbol: string, active: boolean) {
		const existing = this.tickers.find((ticker) => ticker.symbol === symbol);
		if (!existing) {
			throw new Error(`Unknown ticker ${symbol}`);
		}
		existing.active = active;
		existing.updatedAt = Date.now();
		this.emit("change", { ticker: { ...existing } });
	}

	async refreshListings() {
		// no-op for tests
	}
}

function buildTicker(symbol: string): TickerState {
	const now = Date.now();
	return {
		symbol,
		hyperliquidSymbol: symbol,
		displayName: `${symbol} Perpetual`,
		defaultActive: true,
		allowTrading: true,
		subscriptions: { trades: true, bbo: true },
		aliases: [],
		tags: [],
		metadata: undefined,
		active: true,
		listed: true,
		resolvedSymbol: symbol,
		createdAt: now,
		updatedAt: now,
	};
}

vi.mock("../market-data", () => ({
	createMarketDataService: vi.fn(() => mockMarketClient),
	marketState: mockMarketState,
}));

const runDecisionLoop = vi.fn(async (prompt: string, cadence?: string) => {
	if (prompt.includes("[medium]")) {
		return {
			decision: null,
			finalOutput: "Hold medium cadence",
			toolCalls: [],
		};
	}
	return {
		decision: { side: "buy", size: 0.1 },
		finalOutput: "Go long",
		toolCalls: [],
	};
});

vi.mock("../trading-agent", () => ({
	runDecisionLoop,
}));

const runParallelDecisionLoop = vi.fn(async (prompt: string, cadence?: string) => {
	return {
		decision: null,
		finalOutput: "[medium] hold from parallel workflow",
		toolCalls: [],
	};
});

vi.mock("../agents/parallel-workflow", () => ({
	runParallelDecisionLoop,
	buildOrchestratorPrompt: vi.fn((ticker: any, cadence: string) => `[${cadence}] orchestrator prompt for ${ticker.symbol}`),
}));

vi.mock("../lib/convex-client", () => ({
	getConvexClient: () => ({
		mutation: vi.fn().mockResolvedValue(undefined),
	}),
}));

vi.mock("../execution/hyperliquid-client", () => ({
	HyperliquidExecutor: vi.fn().mockImplementation(() => ({
		placeOrder: vi.fn().mockResolvedValue({ status: "ok" }),
	})),
}));

vi.mock("../execution/executor", () => ({
	ensurePortfolioHydrated: vi.fn().mockResolvedValue(undefined),
	getPortfolioState: vi.fn(() => ({
		balance: 1_000,
		positions: {},
		updatedAt: Date.now(),
		realizedPnl: 0,
		markPrices: {},
		openRisk: 0,
		equity: 1_000,
	})),
}));

let LiveRunner: typeof import("../live-runner").LiveRunner;

describe("LiveRunner cadences", () => {
	beforeEach(async () => {
		vi.resetModules();
		Object.keys(mockListeners).forEach((key) => delete mockListeners[key]);
		mockMetrics.queueLength = 0;
		mockMetrics.dropsLastSecond = 0;
		mockMetrics.lastResetMs = Date.now();
		mockMarketState.updateQuote.mockClear();
		mockMarketState.pushTrade.mockClear();
		mockMarketState.getQuote.mockClear();
		mockMarketState.getPrices.mockClear();
		mockMarketClient.on.mockClear();
		mockMarketClient.disconnect.mockClear();
		mockMarketClient.configureDrain.mockClear();
		runDecisionLoop.mockClear();
		runParallelDecisionLoop.mockClear();
		const mod = await import("../live-runner");
		LiveRunner = mod.LiveRunner;
	});

	afterEach(() => {
		vi.useRealTimers();
	});

	it("cycles high and medium cadences and updates global diagnostics", async () => {
		vi.useFakeTimers();
		const runner = new LiveRunner({
			registry: new StubTickerRegistry([buildTicker("ETH")]) as unknown as TickerRegistry,
			cadences: { high: 500, medium: 2_000 },
			logHoldDecisions: true,
		});

	runner.start();
	
	// Wait for warmup period (3000ms) + initial high cadence triggers
	await vi.advanceTimersByTimeAsync(3_500);
	expect(runDecisionLoop).toHaveBeenCalled();
	expect(runDecisionLoop).toHaveBeenCalledWith(
		expect.stringContaining("[high]"),
		"high",
	);

	// Clear and advance past the medium cadence interval (2000ms)
	runDecisionLoop.mockClear();
	runParallelDecisionLoop.mockClear();
	await vi.advanceTimersByTimeAsync(2_500);
	
	// Medium cadence uses runParallelDecisionLoop
	expect(runParallelDecisionLoop).toHaveBeenCalled();
	expect(runParallelDecisionLoop).toHaveBeenCalledWith(
		expect.stringContaining("[medium]"),
		"medium",
		true,
	);

		const globalState = (globalThis as Record<string, unknown>).__HYPERLIQUID_RUNNER__ as
			| undefined
			| {
				cadences: Record<string, number>;
				lastDecisionAt: Record<string, number>;
				tickers: Array<{ symbol: string }>;
			};
		expect(globalState).toBeDefined();
		expect(globalState?.cadences.high).toBe(500);
		expect(globalState?.lastDecisionAt.high).toBeGreaterThan(0);
		expect(globalState?.tickers[0]?.symbol).toBe("ETH");

		runner.stop();
	});

	it("skips high cadence under high backpressure", async () => {
		vi.useFakeTimers();
		const runner = new LiveRunner({
			registry: new StubTickerRegistry([buildTicker("ETH")]) as unknown as TickerRegistry,
			cadences: { high: 400, medium: 0 },
		});

	runner.start();
	await vi.advanceTimersByTimeAsync(3_000);
	await vi.advanceTimersByTimeAsync(400);
	expect(runDecisionLoop).toHaveBeenCalled();

		runDecisionLoop.mockClear();
		for (const listener of mockListeners.backpressure ?? []) {
			listener("high");
		}

		await vi.advanceTimersByTimeAsync(400);
		expect(runDecisionLoop).not.toHaveBeenCalled();

		runner.stop();
	});
});
