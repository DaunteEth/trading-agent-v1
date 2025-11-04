import { api } from "../convex/_generated/api";
import { randomUUID } from "node:crypto";
import { getConvexClient } from "./lib/convex-client";
import { createMarketDataService, marketState } from "./market-data";
import type {
	MarketDataClient,
	BackpressureMetrics,
} from "./market-data/client";
import {
	TickerRegistry,
	type TickerChangeEvent,
	type TickerState,
} from "./lib/tickers";
import { runDecisionLoop } from "./trading-agent";
import { runParallelDecisionLoop, buildOrchestratorPrompt } from "./agents/parallel-workflow";
import { config } from "./lib/config";
import { HyperliquidExecutor } from "./execution/hyperliquid-client";
import {
	ensurePortfolioHydrated,
	getPortfolioState,
} from "./execution/executor";
import { adaptiveStrategy } from "./analysis/adaptive-strategy";
import { getStopLossMonitor } from "./execution/stop-loss-monitor";

type CadenceLabel = "high" | "medium";

interface LiveRunnerOptions {
	registry: TickerRegistry;
	decisionIntervalMs?: number;
	logHoldDecisions?: boolean;
	enableLiveExecution?: boolean;
	cadences?: Partial<Record<CadenceLabel, number>>;
	drainOverrides?: {
		intervalMs?: number;
		batchSize?: number;
		maxQueueLength?: number;
	};
}

interface ExecutionRequest {
	coin: string;
	side: "buy" | "sell";
	size: number;
	rationale: string;
}

export class LiveRunner {
	private readonly registry: TickerRegistry;
	private activeTickerMap = new Map<string, TickerState>();
	private activeTickers: TickerState[] = [];
	private readonly decisionIntervalMs: number;
	private readonly logHoldDecisions: boolean;
	private readonly enableLiveExecution: boolean;
	private readonly cadenceIntervals: Record<CadenceLabel, number>;
	private readonly cadenceTimers = new Map<CadenceLabel, NodeJS.Timeout>();
	private readonly cadenceLocks = new Set<CadenceLabel>();
	private marketDataClient: MarketDataClient | null = null;
	private botControlCheckInterval: NodeJS.Timeout | null = null;
	private shouldStop = false;
	private executor: HyperliquidExecutor | null = null;
	private stopLossMonitor = getStopLossMonitor();
	private lastDecisionAt: Record<CadenceLabel, number> = {
		high: 0,
		medium: 0,
	};
	private cadenceStats: Record<CadenceLabel, { decisions: number; holds: number }> =
		{
			high: { decisions: 0, holds: 0 },
			medium: { decisions: 0, holds: 0 },
		};
	private backpressureLevel: "low" | "medium" | "high" = "low";
	private backpressureWarnings = 0;
	private readonly drainOverrides?: LiveRunnerOptions["drainOverrides"];
	private readonly handleTickerChange = (_event: TickerChangeEvent) => {
		this.syncActiveTickers(this.registry.getTickers());
	};
	private readonly handleTickerRefresh = (event: { tickers: TickerState[] }) => {
		this.syncActiveTickers(event.tickers);
	};

	constructor(options: LiveRunnerOptions) {
		this.registry = options.registry;
		const highCadence =
			options.cadences?.high ??
			options.decisionIntervalMs ??
			1_000;
		const mediumCadence = options.cadences?.medium ?? 300_000;
		this.cadenceIntervals = {
			high: Math.max(200, highCadence),
			medium: Math.max(0, mediumCadence),
		};
		this.decisionIntervalMs = this.cadenceIntervals.high;
		this.logHoldDecisions = options.logHoldDecisions ?? false;
		this.enableLiveExecution = options.enableLiveExecution ?? false;
		this.drainOverrides = options.drainOverrides;

		this.syncActiveTickers(this.registry.getTickers());
		this.registry.on("change", this.handleTickerChange);
		this.registry.on("refresh", this.handleTickerRefresh);

		if (this.enableLiveExecution) {
			try {
				this.executor = new HyperliquidExecutor();
			} catch (error) {
				console.warn("Live execution disabled:", error);
			}
		}
	}

	start() {
		if (this.cadenceTimers.size > 0) return;

		// Start bot control state monitoring
		this.startBotControlMonitoring();

		const drainConfig = this.resolveDrainConfig();
		this.cadenceStats = {
			high: { decisions: 0, holds: 0 },
			medium: { decisions: 0, holds: 0 },
		};
		this.lastDecisionAt = { high: 0, medium: 0 };
		this.backpressureWarnings = 0;
		const initialSymbols = this.activeTickers.map(
			(ticker) => ticker.resolvedSymbol,
		);
		if (initialSymbols.length === 0) {
			console.warn(
				"[runner] No active tickers available at start; decision loops will idle until tickers are enabled.",
			);
		}
		
		console.log(`[runner] Creating market data service with optimized drain config:`, {
			intervalMs: drainConfig.drain?.intervalMs ?? 50,
			batchSize: drainConfig.drain?.batchSize ?? 500,
			maxQueueLength: drainConfig.drain?.maxQueueLength ?? 10000,
		});
		
		this.marketDataClient = createMarketDataService(initialSymbols, drainConfig);

		// Listen for backpressure events
		this.marketDataClient.on("backpressure", (level) => {
			this.backpressureLevel = level;
			if (level === "high") {
				this.backpressureWarnings++;
				console.warn(
					`High backpressure (${this.backpressureWarnings} warnings). Decision loop may skip.`,
				);
			}
			this.updateGlobalDiagnostics();
		});

		// Start stop loss monitor once market data is connected
		if (!this.stopLossMonitor.isRunning()) {
			this.stopLossMonitor.start();
		}

		// Wait for initial market data before starting decision loop
		// Historical data has already been loaded in main.ts, so this is just
		// a brief wait for WebSocket connection to establish and first quotes to arrive
		const warmupMs = 2000; // Reduced from 3000ms since historical data is pre-loaded
		console.log(
			`Waiting ${warmupMs}ms for WebSocket connection before first decision...`,
		);

		setTimeout(() => {
			for (const [cadence, interval] of Object.entries(
				this.cadenceIntervals,
			) as Array<[CadenceLabel, number]>) {
				if (interval <= 0) continue;
				const timer = setInterval(() => {
					void this.tick(cadence);
				}, interval);
				this.cadenceTimers.set(cadence, timer);
			}

			console.log(
				`Live runner started for ${
					this.activeTickers.length > 0
						? this.activeTickers
								.map((ticker) => ticker.symbol)
								.join(", ")
						: "no active tickers"
				} | high cadence ${
					this.cadenceIntervals.high
				}ms | medium cadence ${this.cadenceIntervals.medium}ms`,
			);
			if (this.enableLiveExecution && this.executor) {
				console.log("Live execution ENABLED - real orders will be placed");
			} else {
				console.log("Live execution DISABLED - paper trading only");
			}
			this.updateGlobalDiagnostics();
		}, warmupMs);
	}

	stop() {
		this.shouldStop = true;
		
		if (this.botControlCheckInterval) {
			clearInterval(this.botControlCheckInterval);
			this.botControlCheckInterval = null;
		}
		
		for (const timer of this.cadenceTimers.values()) {
			clearInterval(timer);
		}
		this.cadenceTimers.clear();
		this.registry.off("change", this.handleTickerChange);
		this.registry.off("refresh", this.handleTickerRefresh);
		if (this.marketDataClient) {
			this.marketDataClient.disconnect();
			this.marketDataClient = null;
		}
		if (this.stopLossMonitor.isRunning()) {
			this.stopLossMonitor.stop();
		}
		console.log(
			`Runner stopped. Total backpressure warnings: ${this.backpressureWarnings}`,
		);
	}

	private resolveDrainConfig(): NonNullable<Parameters<
		typeof createMarketDataService
	>[1]> {
		const overrides = this.drainOverrides ?? {};
		const safeHighInterval =
			this.cadenceIntervals.high && this.cadenceIntervals.high > 0
				? this.cadenceIntervals.high
				: this.decisionIntervalMs;
		
		// OPTIMIZATION: With 60s cadence + multi-timeframe processing, we need larger queues
		const baseDrainInterval =
			overrides.intervalMs ??
			Math.max(50, Math.floor(safeHighInterval / 20)); // Slower drain for 60s cadence
		
		const batchSize =
			overrides.batchSize ??
			(safeHighInterval >= 60_000 ? 500 : 250); // Larger batches for minute cadence
		
		const maxQueueLength =
			overrides.maxQueueLength ??
			(safeHighInterval >= 60_000 ? 10_000 : 3_000); // Much larger queue for minute cadence

		return {
			drain: {
				intervalMs: baseDrainInterval,
				batchSize,
				maxQueueLength,
			},
		};
	}

	private async tick(cadence: CadenceLabel) {
		// Check if bot should stop
		if (this.shouldStop) {
			console.log(`[${cadence}] Bot stop requested, skipping tick`);
			return;
		}

		// Check if bot is allowed to run (UI control)
		try {
			const client = getConvexClient();
			const botState = await client.query(api.botControl.state.getBotControlState, {});
			if (!botState?.isRunning) {
				// Silently skip - bot is paused by UI
				return;
			}
		} catch (error) {
			console.error(`[${cadence}] Failed to check bot control state, skipping tick:`, error);
			return;
		}

		await ensurePortfolioHydrated();
		const interval = this.cadenceIntervals[cadence];
		if (!interval || interval <= 0) return;

		if (this.cadenceLocks.has(cadence)) {
			return;
		}

		const now = Date.now();
		if (now - this.lastDecisionAt[cadence] < Math.floor(interval * 0.4)) {
			return;
		}

		if (cadence === "high" && this.backpressureLevel === "high") {
			console.warn("[high] Skipping decision loop due to high backpressure");
			return;
		}

		this.cadenceLocks.add(cadence);
		this.lastDecisionAt[cadence] = now;

		try {
			for (const ticker of this.activeTickers) {
				const prompt = this.buildPrompt(ticker, cadence);
				const wireSymbol = ticker.resolvedSymbol;
				try {
					// Use parallel workflow for medium cadence, single agent for high cadence
					const useParallel = cadence === "medium";
					const run = useParallel
						? await runParallelDecisionLoop(buildOrchestratorPrompt(ticker, cadence), cadence, true)
						: await runDecisionLoop(prompt, cadence);
					if (run.decision) {
						this.cadenceStats[cadence].decisions += 1;
						console.log(
							`[${cadence}] Agent decision ${ticker.symbol} (${wireSymbol}):`,
							run.decision,
						);
						if (this.enableLiveExecution && this.executor) {
							await this.executeDecision(ticker, run.decision, cadence);
						}
					} else {
						this.cadenceStats[cadence].holds += 1;
						if (this.logHoldDecisions || cadence === "medium") {
							console.log(
								`[${cadence}] Agent hold ${ticker.symbol} (${wireSymbol}):\n${run.finalOutput}`,
							);
						}
					}
					await this.logAgentRun(ticker, run, cadence);
					
					// Periodically update adaptive parameters after trades
					if (run.decision && cadence === "medium") {
						try {
							const performance = await getConvexClient().query(
								api.market.getHistoricalPerformance.getHistoricalPerformance,
								{
									coin: ticker.resolvedSymbol,
									lookbackHours: 24,
									minTrades: 5,
								},
							);
							
							// Store adaptive params even with 0 trades (initializes base config)
							// This allows strategyParams table to be populated from the start
							const params = await adaptiveStrategy.getAdaptiveParameters(ticker.resolvedSymbol);
							const regime = await adaptiveStrategy.detectRegime(ticker.resolvedSymbol);
							
							await adaptiveStrategy.storeAdaptiveParameters(
								ticker.resolvedSymbol,
								params,
								{
									winRate: performance.winRate,
									avgPnl: performance.avgTradePnl,
									trades: performance.totalTrades,
									lookbackHours: performance.lookbackHours,
								},
								regime ?? undefined,
							);
						} catch (error) {
							console.warn(`Failed to update adaptive parameters for ${ticker.symbol}:`, error);
						}
					}
				} catch (error: any) {
					// Handle OpenAI API rate limits gracefully
					if (error?.status === 429 || error?.code === 'insufficient_quota' || error?.type === 'insufficient_quota') {
						console.error(
							`[${cadence}] OpenAI API quota exceeded for ${ticker.symbol} (${wireSymbol}) - skipping this decision loop`,
						);
						// Log a HOLD decision so UI shows something
						await this.logAgentRun(ticker, {
							decision: null,
							finalOutput: `Signal: HOLD (OpenAI API quota exceeded - check billing)`,
							toolCalls: [],
							turnCount: undefined,
							runLatencyMs: 0,
						}, cadence);
					} else {
					console.error(
						`[${cadence}] Decision loop error for ${ticker.symbol} (${wireSymbol})`,
						error,
					);
					}
				}
			}
		} finally {
			this.cadenceLocks.delete(cadence);
			this.updateGlobalDiagnostics();
		}
	}

	private async executeDecision(
		ticker: TickerState,
		decision: unknown,
		cadence: CadenceLabel,
	): Promise<void> {
		if (!this.executor) return;

		try {
			const coin = ticker.resolvedSymbol;
			const decisionObj = decision as {
				side?: string;
				size?: number;
				limitPrice?: number;
			};
			if (!decisionObj.side || !decisionObj.size) {
				console.warn(
					`Invalid decision format for ${ticker.symbol} (${coin}):`,
					decisionObj,
				);
				return;
			}

			const side = decisionObj.side as "buy" | "sell";
			const size = decisionObj.size as number;
			const limitPrice = decisionObj.limitPrice as number | undefined;

			console.log(
				`[${cadence}] Executing: ${side} ${size} ${ticker.symbol} (${coin})${
					limitPrice ? ` @ ${limitPrice}` : " (market)"
				}`,
			);

			const response = await this.executor.placeOrder({
				coin,
				side,
				size,
				limitPrice,
			});

			if (response.status === "ok") {
				console.log(
					`[${cadence}] Order placed successfully for ${ticker.symbol} (${coin})`,
				);
			} else {
				console.warn(
					`[${cadence}] Order failed for ${ticker.symbol} (${coin}): ${
						response.error || "unknown"
					}`,
				);
			}
		} catch (error) {
			console.error(
				`[${cadence}] Execution error for ${ticker.symbol} (${ticker.resolvedSymbol}):`,
				error,
			);
		}
	}

	private buildPrompt(ticker: TickerState, cadence: CadenceLabel): string {
		const coin = ticker.resolvedSymbol;
		const quote = marketState.getQuote(coin);
		const prices = marketState.getPrices(coin).slice(-10);
		const priceSummary = prices.length
			? `recent prices ${prices.map((p) => p.toFixed(2)).join(", ")}`
			: "no recent prices";
		const quoteSummary = quote
			? `bid=${quote.bid ?? "n/a"} ask=${quote.ask ?? "n/a"} updatedAt=${new Date(
					quote.updatedAt,
				).toISOString()}`
			: "no quote";

		const backpressureInfo =
			this.backpressureLevel !== "low"
				? ` [BACKPRESSURE: ${this.backpressureLevel}]`
				: "";
		const metrics = this.marketDataClient?.getBackpressureMetrics();
		const metricsSummary = metrics
			? ` queue=${metrics.queueLength} drops=${metrics.dropsLastSecond}`
			: "";
		const cadenceInfo =
			cadence === "medium"
				? ` medium_last_high_run=${new Date(
						this.lastDecisionAt.high,
					).toISOString()}`
			: "";

		const label =
			ticker.symbol === coin
				? ticker.symbol
				: `${ticker.symbol} (${coin})`;

		return `[${cadence}] Market ${label}: ${priceSummary}; ${quoteSummary}${backpressureInfo}${metricsSummary}${cadenceInfo}`;
	}

	private async logAgentRun(
		ticker: TickerState,
		run: Awaited<ReturnType<typeof runDecisionLoop>>,
		cadence: CadenceLabel,
	) {
		const client = getConvexClient();
		const coin = ticker.resolvedSymbol;
		const snapshot = {
			canonicalSymbol: ticker.symbol,
			coin,
			listed: ticker.listed,
			allowTrading: ticker.allowTrading,
			quote: marketState.getQuote(coin) ?? null,
			prices: marketState.getPrices(coin).slice(-20),
			backpressure: this.backpressureLevel,
			cadence,
		};

		const toolCalls = run.toolCalls.map((call) => ({
			name: call.name,
			latencyMs: call.latencyMs,
			payload: safeStringify({ args: call.args, output: call.output }),
		}));

		const backpressureMetrics = this.marketDataClient?.getBackpressureMetrics() as BackpressureMetrics | undefined;

		try {
			await Promise.all([
				client.mutation(api.agents.logAgentRun.logAgentRun, {
				timestamp: Date.now(),
				runId: randomUUID(),
				coin,
				snapshot: safeStringify({
					...snapshot,
					backpressureMetrics,
					stats: this.cadenceStats,
				}),
				rationale: run.finalOutput,
				toolCalls,
				}).catch((error) => {
					console.error(`Failed to log agent run for ${coin}:`, error);
					// Don't throw - continue with cadence summary
				}),
				client.mutation(api.cadence.logSummary.logCadenceSummary, {
				timestamp: Date.now(),
				coin,
				cadence,
				decisions: this.cadenceStats[cadence]?.decisions ?? 0,
				holds: this.cadenceStats[cadence]?.holds ?? 0,
				backpressure: {
					level: this.backpressureLevel,
					warnings: this.backpressureWarnings,
					queueLength: backpressureMetrics?.queueLength,
					dropsLastSecond: backpressureMetrics?.dropsLastSecond,
				},
				}).catch((error) => {
					console.error(`Failed to log cadence summary for ${coin}:`, error);
					// Don't throw - logging failures shouldn't crash the bot
				}),
			]);
		} catch (error) {
			console.error(`Failed to log agent run for ${coin}:`, error);
			// Don't rethrow - Convex errors shouldn't crash the bot
		}
	}

	private syncActiveTickers(tickers: TickerState[]) {
		const eligible = tickers.filter(
			(ticker) => ticker.active && ticker.listed && ticker.allowTrading,
		);
		const nextMap = new Map<string, TickerState>();
		for (const ticker of eligible) {
			nextMap.set(ticker.resolvedSymbol, ticker);
		}

		const newlyActivated: TickerState[] = [];
		const newlyDeactivated: TickerState[] = [];

		for (const ticker of eligible) {
			if (!this.activeTickerMap.has(ticker.resolvedSymbol)) {
				newlyActivated.push(ticker);
			}
		}
		for (const [resolvedSymbol, ticker] of this.activeTickerMap.entries()) {
			if (!nextMap.has(resolvedSymbol)) {
				newlyDeactivated.push(ticker);
			}
		}

		this.activeTickerMap = nextMap;
		this.activeTickers = Array.from(nextMap.values()).sort((a, b) =>
			a.symbol.localeCompare(b.symbol),
		);

		if (this.marketDataClient) {
			for (const ticker of newlyActivated) {
				console.info(
					`[tickers] Activating ${ticker.symbol} (${ticker.resolvedSymbol})`,
				);
				this.marketDataClient.subscribeTrades(ticker.resolvedSymbol);
				this.marketDataClient.subscribeBbo(ticker.resolvedSymbol);
			}
			for (const ticker of newlyDeactivated) {
				console.info(
					`[tickers] Deactivating ${ticker.symbol} (${ticker.resolvedSymbol})`,
				);
				this.marketDataClient.unsubscribeTrades(ticker.resolvedSymbol);
				this.marketDataClient.unsubscribeBbo(ticker.resolvedSymbol);
			}
		}

		if (newlyActivated.length > 0 || newlyDeactivated.length > 0) {
			this.updateGlobalDiagnostics();
		}
	}

	/**
	 * Monitor Convex botControl state and pause/resume decision-making
	 * Bot process stays alive but respects UI start/stop commands
	 */
	private startBotControlMonitoring() {
		const client = getConvexClient();
		let lastIsRunning: boolean | null = null;
		
		// Check every 5 seconds
		this.botControlCheckInterval = setInterval(async () => {
			try {
			const state = await client.query(api.botControl.state.getBotControlState, {});
				const currentIsRunning = state?.isRunning ?? false;
				
				// Log state changes for debugging
				if (lastIsRunning !== null && lastIsRunning !== currentIsRunning) {
					console.log(`[BotControl] State changed: ${lastIsRunning ? 'RUNNING' : 'PAUSED'} → ${currentIsRunning ? 'RUNNING' : 'PAUSED'} (Session: ${state?.sessionId ?? 'unknown'})`);
				}
				lastIsRunning = currentIsRunning;
			
			// DO NOT exit process - just pause decision-making
			// Bot stays alive, ready to resume when UI clicks Start again
				// The tick() method already checks isRunning before executing decisions
			} catch (error) {
				console.error("[BotControl] Failed to check bot control state:", error);
			}
		}, 5000);
		
		console.log("[BotControl] Monitoring started - bot will respect UI start/stop commands");
	}

	private updateGlobalDiagnostics() {
		const metrics = this.marketDataClient?.getBackpressureMetrics();
		const portfolio = getPortfolioState();
		const globalState = {
			timestamp: Date.now(),
			tickers: this.activeTickers.map((ticker) => ({
				symbol: ticker.symbol,
				resolvedSymbol: ticker.resolvedSymbol,
				listed: ticker.listed,
				allowTrading: ticker.allowTrading,
			})),
			cadences: this.cadenceIntervals,
			lastDecisionAt: { ...this.lastDecisionAt },
			backpressure: {
				level: this.backpressureLevel,
				warnings: this.backpressureWarnings,
				metrics,
			},
			stats: this.cadenceStats,
			risk: {
				openRisk: portfolio.openRisk,
				equity: portfolio.equity,
				utilization:
					portfolio.equity > 0
						? Math.min(1, portfolio.openRisk / portfolio.equity)
						: 0,
			},
		};
		(globalThis as Record<string, unknown>).__HYPERLIQUID_RUNNER__ = globalState;
	}
}

function safeStringify(value: unknown): string {
	try {
		return JSON.stringify(value);
	} catch (error) {
		return JSON.stringify({ error: String(error) });
	}
}
