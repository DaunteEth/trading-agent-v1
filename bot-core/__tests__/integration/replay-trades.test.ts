import { beforeEach, describe, expect, it, vi } from "vitest";

const mockMutation = vi.fn();
const mockQuery = vi.fn();

type TradeRecord = {
	ts: number;
	coin: string;
	side: "buy" | "sell";
	size: number;
	fillPrice: number;
	latencyMs: number;
	rationale: string;
	filters?: string;
};

vi.mock("../../lib/convex-client", () => ({
	getConvexClient: () => ({
		mutation: (...args: unknown[]) => {
			mockMutation(...args);
			return Promise.resolve(null);
		},
		query: (...args: unknown[]) => {
			mockQuery(...args);
			// Track call count to determine which query is being called:
			// First call is getRecentTrades, second call is getLatest
			const callCount = mockQuery.mock.calls.length;
			
			if (callCount === 1) {
				// First call: getRecentTrades returns { trades: T[], isDone: boolean, continueCursor?: string }
				return Promise.resolve({ trades: mockTrades, isDone: true });
			}
			
			// Second call: getLatest returns a single botState object or null
			return Promise.resolve(null);
		},
	}),
}));

let mockTrades: TradeRecord[] = [];

const baseEnv = {
	OPENAI_API_KEY: "test",
	CONVEX_URL: "https://basic-kangaroo-701.convex.cloud",
	CONVEX_DEPLOYMENT: "dev:basic-kangaroo-701",
	PAPER_STARTING_BALANCE: "10000",
	RISK_MAX_NOTIONAL: "5000",
	RISK_MAX_POSITION_PCT: "0.5",
	RISK_MAX_OPEN_RISK_FRACTION: "1",
	RISK_MAX_UNITS_BY_SYMBOL: "ETH:1000,DEFAULT:1000",
};

beforeEach(() => {
	vi.resetModules();
	mockMutation.mockReset();
	mockQuery.mockReset();
	mockTrades = [];
	Object.assign(process.env, baseEnv);
});

async function loadExecutor() {
	const module = await import("../../execution/executor");
	return module;
}

async function loadAnalysis() {
	const module = await import("../../analysis/performance-analyzer");
	return module;
}

describe("Convex replay integration", () => {
	it("restores portfolio state after sequence of trades", async () => {
		mockTrades = [
			{
				ts: Date.now(),
				coin: "ETH",
				side: "buy",
				size: 1,
				fillPrice: 1000,
				latencyMs: 20,
				rationale: "enter",
				filters: "{}",
			},
			{
				ts: Date.now() + 10,
				coin: "ETH",
				side: "sell",
				size: 0.4,
				fillPrice: 1100,
				latencyMs: 15,
				rationale: "trim",
				filters: "{}",
			},
		];

		const { executePaperTrade } = await loadExecutor();
		const first = await executePaperTrade({
			coin: "ETH",
			side: "buy",
			size: 1,
			price: 1000,
			rationale: "enter",
			filters: {
				signal: "HOLD",
				momentumShort: 0,
				momentumLong: 0,
				momentumScore: 0,
				volatility: 0,
				cooldownActive: false,
				priceChangePct: 0,
				confidence: 0,
				rawConfidence: 0,
				notes: "test",
				targetPositionSize: 0,
				historySamples: 0,
				historyDurationSec: 0,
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
			},
		latencyMs: 20,
	});
		expect(await first.success).toBe(true);

		const second = await executePaperTrade({
			coin: "ETH",
			side: "sell",
			size: 0.4,
			price: 1100,
			rationale: "trim",
			filters: {
				signal: "HOLD",
				momentumShort: 0,
				momentumLong: 0,
				momentumScore: 0,
				volatility: 0,
				cooldownActive: false,
				priceChangePct: 0,
				confidence: 0,
				rawConfidence: 0,
				notes: "test",
				targetPositionSize: 0,
				historySamples: 0,
				historyDurationSec: 0,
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
			},
			latencyMs: 15,
		});
		expect(second.success).toBe(true);

		const { runPerformanceAnalysis } = await loadAnalysis();
	const metrics = await runPerformanceAnalysis();
	expect(metrics.trades).toBeGreaterThanOrEqual(2);
	expect(mockMutation).toHaveBeenCalled();
	expect(mockMutation.mock.calls.length).toBeGreaterThanOrEqual(2);
	expect(mockQuery).toHaveBeenCalled();
	});
});
