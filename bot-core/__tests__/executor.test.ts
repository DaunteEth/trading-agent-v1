import { beforeEach, describe, expect, it, vi } from "vitest";

const mockMutation = vi.fn();

vi.mock("../lib/convex-client", () => ({
	getConvexClient: () => ({
		mutation: (...args: unknown[]) => {
			mockMutation(...args);
			return Promise.resolve(null);
		},
	}),
}));

const baseEnv = {
	OPENAI_API_KEY: "test",
	CONVEX_URL: "https://example.convex.cloud",
	CONVEX_DEPLOYMENT: "dev",
	PAPER_STARTING_BALANCE: "10000",
	RISK_MAX_NOTIONAL: "5000",
	RISK_MAX_POSITION_PCT: "0.5",
	RISK_MAX_OPEN_RISK_FRACTION: "1",
	RISK_MAX_UNITS_BY_SYMBOL: "ETH:1000,DEFAULT:1000",
};

const filters = {
	signal: "HOLD" as const,
	momentumShort: 0,
	momentumLong: 0,
	momentumScore: 0,
	volatility: 0,
	priceChangePct: 0,
	confidence: 0,
	cooldownActive: false,
	notes: "test",
	targetPositionSize: 0,
	historySamples: 0,
	historyDurationSec: 0,
	rawConfidence: 0,
	lastPrice: 0,
	supportLevel: null,
	resistanceLevel: null,
	stopPrice: null,
	targetPrice: null,
	riskRewardRatio: null,
	openRiskFraction: 0,
	riskRewardGate: false,
	openRiskGate: false,
	volatilityGate: false,
	historyGate: false,
	momentumGate: false,
	momentumShortThreshold: 0,
	momentumLongThreshold: 0,
};

async function loadExecutor() {
	const module = await import("../execution/executor");
	return module;
}

beforeEach(() => {
	vi.resetModules();
	mockMutation.mockReset();
	Object.assign(process.env, baseEnv);
});

describe("executePaperTrade", () => {
	it("rejects trades that exceed max notional", async () => {
		const { executePaperTrade } = await loadExecutor();
		const result = await executePaperTrade({
			coin: "ETH",
			side: "buy",
			size: 200,
			price: 30,
			rationale: "oversized",
			filters,
			latencyMs: 12,
		});
		expect(result.success).toBe(false);
		expect(result.message).toContain("max notional");
	});

	it("executes buy trades and logs to Convex", async () => {
	const executor = await loadExecutor();
	const result = await executor.executePaperTrade({
		coin: "ETH",
		side: "buy",
		size: 1,
		price: 1000,
		rationale: "enter position",
		filters,
		latencyMs: 5,
	});
	expect(result.success).toBe(true);
	expect(result.logEntry).toBeDefined();
	await vi.waitFor(() => {
		expect(mockMutation).toHaveBeenCalled();
		const lastCall = mockMutation.mock.calls.at(-1);
		expect(lastCall).toBeDefined();
		const [, payload] = lastCall ?? [];
		expect(payload).toBeDefined();
	});
	const portfolio = executor.getPortfolioState();
	expect(portfolio.positions.ETH?.lots).toHaveLength(1);
	expect(portfolio.positions.ETH?.lots?.[0].size).toBeCloseTo(1);
	});

	it("realizes pnl on partial exit and updates portfolio snapshot", async () => {
	const executor = await loadExecutor();
	const entry = await executor.executePaperTrade({
		coin: "ETH",
		side: "buy",
		size: 1,
		price: 1000,
		rationale: "enter",
			filters,
			latencyMs: 5,
		});
		expect(entry.success).toBe(true);

	const exit = await executor.executePaperTrade({
		coin: "ETH",
		side: "sell",
		size: 0.4,
		price: 1100,
		rationale: "partial exit",
		filters,
		latencyMs: 6,
	});
	expect(exit.success).toBe(true);
	expect(exit.logEntry?.realizedPnl).toBeCloseTo(40);
	expect(exit.logEntry?.positionSizeAfter).toBeCloseTo(0.6);
expect(exit.logEntry?.lotsAfter).toBeDefined();
	const lotsAfter = JSON.parse(exit.logEntry!.lotsAfter!);
	expect(lotsAfter).toHaveLength(1);
	expect(lotsAfter[0].size).toBeCloseTo(0.6);
	expect(lotsAfter[0].price).toBeCloseTo(1000);

	const snapshot = executor.getPortfolioState();
	expect(snapshot.realizedPnl).toBeCloseTo(40);
	expect(snapshot.positions.ETH?.size).toBeCloseTo(0.6);
	expect(snapshot.positions.ETH?.lots).toHaveLength(1);
	expect(snapshot.balance).toBeCloseTo(9440, 0);
	});

	it("rejects sell trades when position size is insufficient", async () => {
		const { executePaperTrade } = await loadExecutor();
		const result = await executePaperTrade({
			coin: "ETH",
			side: "sell",
			size: 1,
			price: 1500,
			rationale: "no position",
			filters,
			latencyMs: 3,
		});
		expect(result.success).toBe(false);
		expect(result.message).toContain("Position too small");
	});
});
