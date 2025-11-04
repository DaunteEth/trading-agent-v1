import { Runner } from "@openai/agents";
import { orchestratorAgent } from "./orchestrator";
import { runDecisionLoop } from "../trading-agent";
import type { TickerState } from "../lib/tickers";
import type { AgentRunResult, TradeDecision } from "../lib/types";

type CadenceLabel = "high" | "medium";

/**
 * Run decision loop using parallel agent workflow (orchestrator coordinates specialized agents).
 * Falls back to single agent if parallel workflow fails.
 */
export async function runParallelDecisionLoop(
	prompt: string,
	cadence?: CadenceLabel,
	useParallelWorkflow: boolean = true,
): Promise<AgentRunResult> {
	if (!useParallelWorkflow) {
		return runDecisionLoop(prompt, cadence);
	}

	try {
		const runner = new Runner();
		const result = await runner.run(orchestratorAgent, [
			{ role: "user", content: prompt },
		], { maxTurns: 5 });

		// Extract finalOutput - handle undefined case
		// Ensure we always return a string to match AgentRunResult type
		let finalOutput: string;
		if (typeof result.finalOutput === "string") {
			finalOutput = result.finalOutput;
		} else if (result.finalOutput !== undefined && result.finalOutput !== null) {
			finalOutput = JSON.stringify(result.finalOutput);
		} else {
			finalOutput = "";
		}

		// Extract tool calls from orchestrator tool outputs
		// The orchestrator's tools return { output, toolCalls } which we can extract
		const toolCalls: Array<{
			name: string;
			args: unknown;
			output: unknown;
			latencyMs: number;
		}> = [];

		// Try to extract tool calls from nested tool outputs
		// Orchestrator tools return { output, toolCalls } structures
		// Note: RunResult doesn't directly expose toolCalls, so we use type assertion
		const resultAny = result as any;
		if (resultAny.toolCalls && Array.isArray(resultAny.toolCalls)) {
			for (const tc of resultAny.toolCalls) {
				if (tc && typeof tc === 'object' && 'name' in tc) {
					const toolCall: {
						name: string;
						args: unknown;
						output: unknown;
						latencyMs: number;
					} = {
						name: String(tc.name ?? ''),
						args: tc.args ?? {},
						output: tc.output ?? null,
						latencyMs: Number(tc.latencyMs ?? 0),
					};
					toolCalls.push(toolCall);

					// Also extract nested tool calls from tool outputs
					if (tc.output && typeof tc.output === 'object' && 'toolCalls' in tc.output) {
						const nestedOutput = tc.output as { toolCalls?: Array<{ name?: string; args?: unknown; output?: unknown }> };
						if (Array.isArray(nestedOutput.toolCalls)) {
							for (const nestedTc of nestedOutput.toolCalls) {
								if (nestedTc && typeof nestedTc === 'object' && 'name' in nestedTc) {
									toolCalls.push({
										name: String(nestedTc.name ?? ''),
										args: nestedTc.args ?? {},
										output: nestedTc.output ?? null,
										latencyMs: 0, // Nested calls don't have latency info
									});
								}
							}
						}
					}
				}
			}
		}

		// Extract decision from orchestrator tool calls
		const decision = extractDecisionFromOrchestrator(toolCalls);

		// Extract turnCount safely
		const turnCount: number | undefined = resultAny.turnCount !== undefined ? Number(resultAny.turnCount) : undefined;

		return {
			decision,
			finalOutput,
			toolCalls,
			turnCount,
		};
	} catch (error: any) {
		// Handle OpenAI API rate limits - fallback to single agent which also handles rate limits
		if (error?.status === 429 || error?.code === 'insufficient_quota' || error?.type === 'insufficient_quota') {
			console.warn(`[ParallelWorkflow] OpenAI API quota exceeded, falling back to single agent`);
			// Fallback to single agent which will handle the rate limit gracefully
			return runDecisionLoop(prompt, cadence);
		}
		console.warn(
			`[ParallelWorkflow] Failed, falling back to single agent:`,
			error,
		);
		// Fallback to single agent
		return runDecisionLoop(prompt, cadence);
	}
}

/**
 * Extract trade decision from orchestrator tool calls.
 * Looks for execution results in the tool call chain.
 */
function extractDecisionFromOrchestrator(
	toolCalls: Array<{
		name: string;
		args: unknown;
		output: unknown;
	}>,
): TradeDecision | null {
	// Look for execute_trade tool call in the orchestrator's chain
	for (const call of toolCalls) {
		if (call.name === "execute_trade") {
			const result = call.output as {
				output?: string;
				toolCalls?: Array<{
					name: string;
					output: unknown;
				}>;
			};

			// Look for actual execution result in nested tool calls
			if (result.toolCalls) {
				for (const nestedCall of result.toolCalls) {
					if (nestedCall.name === "execute_trade") {
						const execResult = nestedCall.output as {
							success?: boolean;
							logEntry?: unknown;
						};

						if (execResult.success && execResult.logEntry) {
							// Return decision formatted similarly to single agent
							const logEntry = execResult.logEntry as {
								coin: string;
								side: "buy" | "sell";
								size: number;
								rationale: string;
								filters?: string;
							};

							// Parse filters if available
							let filters;
							try {
								filters = logEntry.filters
									? JSON.parse(logEntry.filters)
									: undefined;
							} catch {
								filters = undefined;
							}

							return {
								coin: logEntry.coin,
								side: logEntry.side,
								size: logEntry.size,
								rationale: logEntry.rationale,
								filters,
							};
						}
					}
				}
			}
		}
	}

	return null;
}

/**
 * Build prompt for orchestrator agent.
 */
export function buildOrchestratorPrompt(
	ticker: TickerState,
	cadence: CadenceLabel,
): string {
	const coin = ticker.resolvedSymbol;
	const cadenceContext =
		cadence === "high"
			? "High-frequency cadence - focus on quick tactical decisions"
			: "Medium-frequency cadence - review broader market state and provide detailed analysis";

	return `Analyze ${ticker.symbol} (${coin}) and make a trading decision.

${cadenceContext}

Steps:
1. Analyze market conditions using MarketAnalysisAgent
2. If signal is BUY or SELL, assess risk using RiskAgent
3. If risk is approved, execute trade using ExecutionAgent
4. Provide complete rationale for the final decision

Coin: ${coin}
Symbol: ${ticker.symbol}
Cadence: ${cadence}`;
}

