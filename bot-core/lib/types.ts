import type { AdaptiveParameters } from "../analysis/adaptive-strategy";
export type TradeSide = "buy" | "sell";
export type CadenceLabel = "high" | "medium" | "analysis" | "manual" | "backtest" | "monitor";

export interface MarketQuote {
	coin: string;
	last: number | null;
	bid: number | null;
	ask: number | null;
	spreadBps: number | null;
	updatedAt: number;
}

export interface TradeDecision {
	coin: string;
	side: TradeSide;
	size: number;
	rationale: string;
	filters: StrategySnapshot;
}

export interface StrategySnapshot {
	signal: "BUY" | "SELL" | "HOLD";
	momentumShort: number;
	momentumLong: number;
	momentumScore: number;
	rawConfidence: number;
	volatility: number;
	priceChangePct: number;
	confidence: number;
	cooldownActive: boolean;
	notes?: string;
	targetPositionSize?: number;
	historySamples: number;
	historyDurationSec: number;
	lastPrice: number | null;
	supportLevel: number | null;
	resistanceLevel: number | null;
	stopPrice: number | null;
	targetPrice: number | null;
	riskRewardRatio: number | null;
	openRiskFraction: number | null;
	riskRewardGate: boolean;
	openRiskGate: boolean;
	volatilityGate: boolean;
	historyGate: boolean;
	momentumGate: boolean;
	momentumShortThreshold: number;
	momentumLongThreshold: number;
	adaptiveParams?: AdaptiveParameters;
}

export interface PortfolioPosition {
	size: number;
	avgEntryPrice: number;
	lots: PositionLot[];
	stopPrice?: number;
	targetPrice?: number;
}

export interface PortfolioState {
	balance: number;
	positions: Record<string, PortfolioPosition>;
	updatedAt: number;
	realizedPnl: number;
	markPrices: Record<string, number>;
	openRisk: number;
	equity: number;
}

export interface PositionLot {
	size: number;
	price: number;
	openedAt: number;
}

export interface TradeLogEntry {
	ts: number;
	coin: string;
	side: TradeSide;
	size: number;
	fillPrice: number;
	latencyMs: number;
	rationale: string;
	filters?: string;
	realizedPnl?: number;
	positionSizeAfter?: number;
	lotsAfter?: string;
	cadence?: string;
	balanceAfter?: number;
	equityAfter?: number;
	openRiskAfter?: number;
	stopPrice?: number;
	targetPrice?: number;
	entryPrice?: number;
}

export interface AgentRunResult {
	decision: TradeDecision | null;
	finalOutput: string;
	toolCalls: Array<{
		name: string;
		args: unknown;
		output: unknown;
		latencyMs: number;
	}>;
	turnCount?: number;
	runLatencyMs?: number;
}
