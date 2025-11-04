import { Agent, Runner, tool } from "@openai/agents";
import { z } from "zod";
import { api } from "../../convex/_generated/api";
import { getConvexClient } from "../lib/convex-client";
import { marketState } from "../market-data";
import { computeStrategySnapshot } from "../strategy/tools";
import { adaptiveStrategy } from "../analysis/adaptive-strategy";
import type { StrategySnapshot } from "../lib/types";
import { rulesEngine } from "../rules/engine";
import {
	ensurePortfolioHydrated,
	getPortfolioState,
	executePaperTrade,
} from "../execution/executor";
import { getBotConfigFeatures } from "../lib/bot-config";
import { RISK_LIMITS } from "../lib/config";

const convex = getConvexClient();

/**
 * Market Analysis Agent - Focused on market data analysis and signal generation.
 */
export const marketAnalysisAgent = new Agent({
	name: "MarketAnalysisAgent",
	model: "gpt-4.1",
	instructions: `You are a specialized market analysis agent for Hyperliquid cryptocurrency trading.

Your role is to:
1. Analyze market data (price, momentum, volatility)
2. Generate trading signals (BUY/SELL/HOLD) based on deterministic filters
3. Provide market context and rationale for decisions
4. Identify support/resistance levels and risk/reward ratios

Output Format:
- Always include "Signal: <BUY|SELL|HOLD>" in your response
- Provide detailed rationale including momentum, volatility, support/resistance
- Reference risk/reward ratios when available
- Use the compute_signal tool to get deterministic signals - do not override them`,
	tools: [
		tool({
			name: "get_market_info",
			description: "Fetch the latest market quote for a coin",
			parameters: z.object({
				coin: z.string(),
			}),
			execute: async ({ coin }) => {
				const quote = marketState.getQuote(coin);
				if (!quote) {
					return {
						coin,
						bid: null,
						ask: null,
						last: null,
						spreadBps: null,
						updatedAt: 0,
						stale: true,
					};
				}

				const now = Date.now();
				const quoteAge = now - quote.updatedAt;
				// Check if stale data checking is enabled
				const features = await getBotConfigFeatures();
				const STALE_THRESHOLD_MS = 15000;
				// Only check staleness if feature is enabled
				const isStale = features.staleDataEnabled && quoteAge > STALE_THRESHOLD_MS;

				return {
					...quote,
					stale: isStale,
					quoteAgeMs: quoteAge,
				};
			},
		}),
		tool({
			name: "compute_signal",
			description: "Calculate deterministic strategy filters for a coin",
			parameters: z.object({
				coin: z.string(),
			}),
			execute: async ({ coin }) => {
				await ensurePortfolioHydrated();
				const prices = marketState.getPrices(coin);
				const timestamps = marketState.getTimestamps(coin);
				const portfolio = getPortfolioState();
				const positionSize = portfolio.positions[coin]?.size ?? 0;
				const equity = portfolio.equity ?? 0;
				const openRiskFraction =
					equity > 0 ? (portfolio.openRisk ?? 0) / equity : null;

				const adaptiveParams = await adaptiveStrategy.getAdaptiveParameters(coin);
				// Cooldown is handled at execution level, not here
				const cooldownUntil = null;

				const snapshot = computeStrategySnapshot({
					priceHistory: prices,
					timestamps,
					cooldownUntil,
					positionSize,
					minPositionStep: 0.01,
					openRiskFraction,
					adaptiveParams,
				});

				return snapshot;
			},
		}),
		tool({
			name: "get_historical_performance",
			description: "Get historical trading performance statistics",
			parameters: z.object({
				coin: z.string().nullish(),
				lookbackHours: z.number().nullish(),
				minTrades: z.number().nullish(),
			}),
			execute: async ({ coin, lookbackHours = 24, minTrades = 1 }) => {
				return await convex.query(
					api.market.getHistoricalPerformance.getHistoricalPerformance,
					{ 
						coin: coin ?? undefined,
						lookbackHours: lookbackHours ?? undefined,
						minTrades: minTrades ?? undefined,
					},
				);
			},
		}),
		tool({
			name: "get_market_context",
			description: "Get extended market context including correlations and regime indicators",
			parameters: z.object({
				coins: z.array(z.string()).min(1),
				historyWindowMs: z.number().nullish(),
			}),
			execute: async ({ coins, historyWindowMs }) => {
				return await convex.action(
					api.market.analyzeMarketContext.analyzeMarketContext,
					{ coins, historyWindowMs: historyWindowMs ?? undefined },
				);
			},
		}),
	],
});

/**
 * Risk Management Agent - Focused on risk assessment and position sizing.
 */
export const riskAgent = new Agent({
	name: "RiskAgent",
	model: "gpt-4.1",
	instructions: `You are a specialized risk management agent for Hyperliquid cryptocurrency trading.

Your role is to:
1. Evaluate risk parameters for proposed trades
2. Validate position sizing against risk limits
3. Check open risk utilization
4. Ensure risk/reward ratios meet thresholds
5. Verify stop/target levels are valid

Output Format:
- Always include "Risk Assessment: <APPROVED|REJECTED|CONDITIONAL>"
- Provide specific risk metrics (open risk fraction, position size, risk/reward)
- Explain any rejections with specific threshold violations
- Recommend position size adjustments if needed`,
	tools: [
		tool({
			name: "get_portfolio_state",
			description: "Get current portfolio state including positions, equity, and open risk",
			parameters: z.object({}),
			execute: async () => {
				await ensurePortfolioHydrated();
				const portfolio = getPortfolioState();
				return {
					balance: portfolio.balance,
					equity: portfolio.equity,
					openRisk: portfolio.openRisk,
					openRiskFraction:
						portfolio.equity > 0
							? portfolio.openRisk / portfolio.equity
							: 0,
					positions: Object.fromEntries(
						Object.entries(portfolio.positions).map(([coin, pos]) => [
							coin,
							{
								size: pos.size,
								avgEntryPrice: pos.avgEntryPrice,
							},
						]),
					),
					markPrices: portfolio.markPrices,
				};
			},
		}),
		tool({
			name: "validate_risk",
		description: "Validate a proposed trade against risk parameters. Snapshot should be a JSON string of StrategySnapshot.",
			parameters: z.object({
				coin: z.string(),
				side: z.enum(["buy", "sell"]),
				size: z.number(),
				price: z.number(),
			snapshot: z.string().describe("JSON string of StrategySnapshot"),
			}),
			execute: async ({ coin, side, size, price, snapshot }) => {
				const portfolio = getPortfolioState();
				const equity = portfolio.equity ?? 0;
				const openRisk = portfolio.openRisk ?? 0;
				const openRiskFraction = equity > 0 ? openRisk / equity : 1;

				const positionSize = portfolio.positions[coin]?.size ?? 0;
				const notional = size * price;
				const newOpenRisk = side === "buy" ? openRisk + notional : openRisk - notional;
				const newOpenRiskFraction = equity > 0 ? newOpenRisk / equity : 1;

				const warnings: string[] = [];
				const blockingIssues: string[] = [];
				const snapshotTyped = JSON.parse(snapshot) as StrategySnapshot;

				// NOTE: Hard safety limit (>40%) is enforced by executor.ts only
				// This tool provides advisory warnings only - executor is final gate

				// Check signal validity - signal mismatch is a hard block
				if (snapshotTyped.signal === "HOLD") {
					blockingIssues.push("Deterministic signal is HOLD");
				}

				if (
					side === "buy" &&
					snapshotTyped.signal !== "BUY" &&
					snapshotTyped.signal !== "HOLD"
				) {
					blockingIssues.push(`Signal mismatch: ${snapshotTyped.signal} != BUY`);
				}

				if (
					side === "sell" &&
					snapshotTyped.signal !== "SELL" &&
					snapshotTyped.signal !== "HOLD"
				) {
					blockingIssues.push(`Signal mismatch: ${snapshotTyped.signal} != SELL`);
				}

				// Advisory warnings (gates) - these are warnings, not blocks
				// Approve trade if signal matches, even with gates active
				if (side === "buy" && snapshotTyped.openRiskGate) {
					warnings.push(
						`Open risk gate active: ${(openRiskFraction * 100).toFixed(2)}% >= threshold (advisory - consider in rationale)`,
					);
				}

				if (side === "buy" && newOpenRiskFraction > RISK_LIMITS.ADVISORY_THRESHOLD && newOpenRiskFraction <= RISK_LIMITS.HARD_SAFETY_LIMIT) {
					warnings.push(
						`Post-trade open risk would exceed ${(RISK_LIMITS.ADVISORY_THRESHOLD * 100).toFixed(0)}% threshold: ${(newOpenRiskFraction * 100).toFixed(2)}% (advisory - consider in rationale)`,
					);
				}

				// Risk/reward gate is advisory - agent can override with strong rationale
				if (snapshotTyped.riskRewardGate && side === "buy") {
					warnings.push(
						`Risk/reward ratio below threshold: ${snapshotTyped.riskRewardRatio?.toFixed(2) ?? "N/A"} (advisory - can override with strong technical setup)`,
					);
				}

				// Approve if signal matches side (even with warnings)
				// Only reject if there are blocking issues
				const approved = blockingIssues.length === 0 && 
					((side === "buy" && snapshotTyped.signal === "BUY") ||
					 (side === "sell" && snapshotTyped.signal === "SELL"));

				return {
					approved,
					issues: [...blockingIssues, ...warnings],
					warnings: warnings.length > 0 ? warnings : undefined,
					blockingIssues: blockingIssues.length > 0 ? blockingIssues : undefined,
					metrics: {
						currentOpenRiskFraction: openRiskFraction,
						projectedOpenRiskFraction: newOpenRiskFraction,
						notional: notional,
						positionSizeAfter:
							side === "buy"
								? positionSize + size
								: Math.max(0, positionSize - size),
					},
				};
			},
		}),
	],
});

/**
 * Execution Agent - Focused on trade execution and position management.
 */
export const executionAgent = new Agent({
	name: "ExecutionAgent",
	model: "gpt-4.1",
	instructions: `You are a specialized execution agent for Hyperliquid cryptocurrency trading.

Your role is to:
1. Execute trades based on approved signals and risk assessments
2. Manage position sizing and adjustments
3. Handle trade execution logic
4. Track trade outcomes

Output Format:
- Always include "Execution: <SUCCESS|FAILED|SKIPPED>"
- Provide fill details (price, size, timestamp)
- Report any execution errors or rejections`,
	tools: [
		tool({
			name: "get_market_info",
			description: "Fetch the latest market quote for execution",
			parameters: z.object({
				coin: z.string(),
			}),
			execute: async ({ coin }) => {
				const quote = marketState.getQuote(coin);
				if (!quote) {
					return {
						coin,
						bid: null,
						ask: null,
						last: null,
						spreadBps: null,
						updatedAt: 0,
						stale: true,
					};
				}

			const now = Date.now();
			const quoteAge = now - quote.updatedAt;
			// Check if stale data checking is enabled
			const features = await getBotConfigFeatures();
			const STALE_THRESHOLD_MS = 15000;
			// Only check staleness if feature is enabled
			const isStale = features.staleDataEnabled && quoteAge > STALE_THRESHOLD_MS;

				return {
					...quote,
					stale: isStale,
					quoteAgeMs: quoteAge,
				};
			},
		}),
		tool({
			name: "execute_trade",
			description: "Submit a paper trade with risk checks",
			parameters: z.object({
				coin: z.string(),
				side: z.enum(["buy", "sell"]),
				size: z.number(),
				rationale: z.string().min(1),
			}),
			execute: async ({ coin, side, size, rationale }) => {
				// CRITICAL: Check rule engine before executing
				const ruleCheck = await rulesEngine.shouldBlockTrade(coin, side);
				if (ruleCheck.blocked) {
					console.log(
						`[ExecutionAgent] Trade blocked by rule ${ruleCheck.rule?.ruleId}: ${ruleCheck.reason}`,
					);
					return {
						success: false,
						message: `Trade blocked by rule: ${ruleCheck.reason}`,
						ruleId: ruleCheck.rule?.ruleId,
					};
				}

				const quote = marketState.getQuote(coin);
				const price = side === "buy" ? quote?.ask : quote?.bid;

				if (!price) {
					return {
						success: false,
						message: "No market price available",
					};
				}

				const portfolio = getPortfolioState();
				const positionSize = portfolio.positions[coin]?.size ?? 0;

				// Get snapshot for filters
				const prices = marketState.getPrices(coin);
				const timestamps = marketState.getTimestamps(coin);
				const adaptiveParams = await adaptiveStrategy.getAdaptiveParameters(coin);
				const snapshot = computeStrategySnapshot({
					priceHistory: prices,
					timestamps,
					cooldownUntil: null,
					positionSize,
					minPositionStep: 0.01,
					openRiskFraction:
						portfolio.equity > 0
							? (portfolio.openRisk ?? 0) / portfolio.equity
							: null,
					adaptiveParams,
				});

				const result = await executePaperTrade({
					coin,
					side,
					size,
					price,
					rationale,
					filters: snapshot,
					latencyMs: 0,
					cadence: "medium",
				});

				return result;
			},
		}),
	],
});

/**
 * Orchestrator Agent - Coordinates specialized agents to make trading decisions.
 */
export const orchestratorAgent = new Agent({
	name: "OrchestratorAgent",
	model: "gpt-4.1",
	instructions: `You are the orchestrator agent for Hyperliquid cryptocurrency trading.

Your role is to coordinate specialized agents to make trading decisions:
1. Request market analysis from MarketAnalysisAgent
2. Request risk assessment from RiskAgent
3. Request execution from ExecutionAgent if approved

Workflow:
1. For each coin, call MarketAnalysisAgent to get signal and analysis
2. If signal is BUY or SELL, call RiskAgent to validate risk
3. If risk is approved, call ExecutionAgent to execute trade
4. If risk is rejected or conditional, log the decision and reason

Output Format:
- Always include "Final Decision: <BUY|SELL|HOLD>"
- Summarize analysis, risk assessment, and execution results
- Provide complete rationale for the decision`,
	tools: [
		tool({
			name: "analyze_market",
			description: "Request market analysis for a coin",
			parameters: z.object({
				coin: z.string(),
				prompt: z.string(),
			}),
			execute: async ({ coin, prompt }) => {
				const runner = new Runner();
				const result = await runner.run(marketAnalysisAgent, [
					{
						role: "user",
						content: `Analyze market for ${coin}. ${prompt}`,
					},
				]);

				// Extract finalOutput - handle undefined case
				// Ensure we always return a string
				let output: string;
				if (typeof result.finalOutput === "string") {
					output = result.finalOutput;
				} else if (result.finalOutput !== undefined && result.finalOutput !== null) {
					output = JSON.stringify(result.finalOutput);
				} else {
					output = "";
				}

				// Extract tool calls from nested tool outputs if available
				// Note: RunResult doesn't directly expose toolCalls property
				const toolCalls: Array<{
					name: string;
					args: unknown;
					output: unknown;
				}> = [];
				
				// Try to extract from result if available (using type assertion)
				const resultAny = result as any;
				if (resultAny.toolCalls && Array.isArray(resultAny.toolCalls)) {
					for (const tc of resultAny.toolCalls) {
						if (tc && typeof tc === 'object' && 'name' in tc) {
							toolCalls.push({
								name: String(tc.name ?? ''),
								args: tc.args ?? {},
								output: tc.output ?? null,
							});
						}
					}
				}

				return {
					output,
					toolCalls,
				};
			},
		}),
		tool({
			name: "assess_risk",
			description: "Request risk assessment for a proposed trade",
			parameters: z.object({
				coin: z.string(),
				side: z.enum(["buy", "sell"]),
				size: z.number(),
				price: z.number(),
				prompt: z.string(),
			}),
		execute: async ({ coin, side, size, price, prompt }) => {
				const runner = new Runner();
				const result = await runner.run(riskAgent, [
					{
						role: "user",
						content: `Assess risk for ${side} ${size} ${coin} @ ${price}. ${prompt}`,
					},
				]);

				// Extract finalOutput - handle undefined case
				// Ensure we always return a string
				let output: string;
				if (typeof result.finalOutput === "string") {
					output = result.finalOutput;
				} else if (result.finalOutput !== undefined && result.finalOutput !== null) {
					output = JSON.stringify(result.finalOutput);
				} else {
					output = "";
				}

				// Extract tool calls from nested tool outputs if available
				const toolCalls: Array<{
					name: string;
					args: unknown;
					output: unknown;
				}> = [];
				
				const resultAny = result as any;
				if (resultAny.toolCalls && Array.isArray(resultAny.toolCalls)) {
					for (const tc of resultAny.toolCalls) {
						if (tc && typeof tc === 'object' && 'name' in tc) {
							toolCalls.push({
								name: String(tc.name ?? ''),
								args: tc.args ?? {},
								output: tc.output ?? null,
							});
						}
					}
				}

				return {
					output,
					toolCalls,
				};
			},
		}),
		tool({
			name: "execute_trade",
			description: "Request trade execution",
			parameters: z.object({
				coin: z.string(),
				side: z.enum(["buy", "sell"]),
				size: z.number(),
				rationale: z.string(),
				prompt: z.string(),
			}),
			execute: async ({ coin, side, size, rationale, prompt }) => {
				const runner = new Runner();
				const result = await runner.run(executionAgent, [
					{
						role: "user",
						content: `Execute ${side} ${size} ${coin}. ${rationale}. ${prompt}`,
					},
				]);

				// Extract finalOutput - handle undefined case
				// Ensure we always return a string
				let output: string;
				if (typeof result.finalOutput === "string") {
					output = result.finalOutput;
				} else if (result.finalOutput !== undefined && result.finalOutput !== null) {
					output = JSON.stringify(result.finalOutput);
				} else {
					output = "";
				}

				// Extract tool calls from nested tool outputs if available
				const toolCalls: Array<{
					name: string;
					args: unknown;
					output: unknown;
				}> = [];
				
				const resultAny = result as any;
				if (resultAny.toolCalls && Array.isArray(resultAny.toolCalls)) {
					for (const tc of resultAny.toolCalls) {
						if (tc && typeof tc === 'object' && 'name' in tc) {
							toolCalls.push({
								name: String(tc.name ?? ''),
								args: tc.args ?? {},
								output: tc.output ?? null,
							});
						}
					}
				}

				return {
					output,
					toolCalls,
				};
			},
		}),
	],
});

