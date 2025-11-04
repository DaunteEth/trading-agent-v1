import { config } from "./lib/config";
import { TickerRegistry } from "./lib/tickers";
import { LiveRunner } from "./live-runner";
import { instanceLock } from "./lib/instance-lock";
import { getConvexClient } from "./lib/convex-client";
import { api } from "../convex/_generated/api";
import { historicalRecorder } from "./data-collection/historical-recorder";

async function main() {
	console.log("Starting Hyperliquid live runner...");
	
	// Acquire instance lock to prevent multiple bots running
	const lockAcquired = await instanceLock.acquire();
	if (!lockAcquired) {
		console.error("❌ Another bot instance is already running. Exiting.");
		console.error("   To force start, run: rm /tmp/hyperliquid-bot.lock");
		process.exit(1);
	}

	// Check if live execution credentials are available
	const hasLiveCredentials =
		!!config.hyperliquid.privateKey && !!config.hyperliquid.walletAddress;

	const enableLiveExecution =
		process.env.HYPERLIQUID_ENABLE_EXECUTION === "true" && hasLiveCredentials;

	const registry = new TickerRegistry();
	await registry.initialize();

	const overrideCoins = process.env.HYPERLIQUID_COINS;
	if (overrideCoins) {
		const desired = new Set(
			overrideCoins
				.split(",")
				.map((value) => value.trim().toUpperCase())
				.filter(Boolean),
		);
		const tickers = registry.getTickers();
		for (const ticker of tickers) {
			const shouldEnable =
				desired.has(ticker.symbol) || desired.has(ticker.hyperliquidSymbol);
			if (ticker.active !== shouldEnable) {
				await registry.setActive(ticker.symbol, shouldEnable);
			}
		}
	}

	let activeTickers = registry.getActiveTickers();
	if (activeTickers.length === 0) {
		console.warn(
			"[main] No active tickers resolved; enabling ETH and BTC as fallback.",
		);
		for (const symbol of ["ETH", "BTC"]) {
			try {
				await registry.setActive(symbol, true);
			} catch (error) {
				console.warn(`[main] Failed to activate fallback ticker ${symbol}:`, error);
			}
		}
		await registry.refreshListings();
		activeTickers = registry.getActiveTickers();
	}

	const subscriptionSummary =
		activeTickers.length > 0
			? activeTickers
					.map((ticker) =>
						ticker.symbol === ticker.resolvedSymbol
							? ticker.symbol
							: `${ticker.symbol} (${ticker.resolvedSymbol})`,
					)
					.join(", ")
			: "none";
	console.info(`[hyperliquid] subscribing to: ${subscriptionSummary}`);

	// Store bot configuration in Convex for UI display
	try {
		const { getConvexClient } = await import("./lib/convex-client");
		const { api } = await import("../convex/_generated/api");
		const convex = getConvexClient();
		
		// Get existing config to preserve feature toggles
		const existingConfig = await convex.query(api.dashboard.getBotConfig.getBotConfig, {});
		
		await convex.mutation(api.botConfig.upsert.upsertConfig, {
			paperStartingBalance: config.paperStartingBalance,
			strategy: {
				volatilityFloor: config.strategy.volatilityFloor,
				minRiskReward: config.strategy.minRiskReward,
				minLotSize: config.strategy.minLotSize,
				minSamples: config.strategy.minSamples,
				supportPercentile: config.strategy.supportPercentile,
				resistancePercentile: config.strategy.resistancePercentile,
				minTradeNotional: config.strategy.minTradeNotional,
				targetTradeNotional: config.strategy.targetTradeNotional,
			},
			risk: {
				maxOpenRiskFraction: config.risk.maxOpenRiskFraction,
				maxNotional: config.risk.maxNotional,
			},
			cadence: {
			high: Number(process.env.HYPERLIQUID_HIGH_CADENCE_MS ?? "60000"),
				medium: Number(process.env.HYPERLIQUID_MEDIUM_CADENCE_MS ?? "300000"),
			},
			features: existingConfig?.features ?? {
				cooldownEnabled: false, // Default to disabled - user can enable via UI
				staleDataEnabled: true,
			},
		});
		console.log("[main] Bot configuration stored in Convex");
	} catch (error) {
		console.warn("[main] Failed to store bot config in Convex:", error);
		// Don't block startup - config will just use defaults in UI
	}

	// Initialize portfolio state before starting runner to prevent startup errors
	try {
		const { ensurePortfolioHydrated } = await import("./execution/executor");
		await ensurePortfolioHydrated(true); // Force initialization
		console.log("Portfolio state initialized successfully");
	} catch (error) {
		console.warn("Failed to initialize portfolio state, continuing with defaults:", error);
		// Don't block startup - executor will use default values
	}

	// Load trading rules from Convex
	try {
		const { rulesEngine } = await import("./rules/engine");
		const convex = getConvexClient();
		const rawRules = await convex.query(api.rules.getRules.getAllRules, { activeOnly: true });
		
		// Convert Convex rules to TradingRule format (deserialize condition/action)
		const tradingRules = rawRules.map((rule: any) => {
			try {
				const condition = JSON.parse(rule.condition);
				const action = JSON.parse(rule.action);
				
				return {
					ruleId: rule.ruleId,
					type: rule.type as 'global' | 'per-pair',
					coins: rule.coins,
					condition,
					action,
					active: rule.active,
					priority: rule.priority,
					createdAt: rule.createdAt,
					updatedAt: rule.updatedAt,
					createdBy: rule.createdBy as 'user' | 'agent' | 'system',
					description: rule.description,
					firedCount: rule.firedCount ?? 0,
					lastFiredAt: rule.lastFiredAt,
				};
			} catch (error) {
				console.warn(`[main] Failed to deserialize rule ${rule.ruleId}:`, error);
				return null;
			}
		}).filter((rule: any): rule is NonNullable<typeof rule> => rule !== null);
		
		rulesEngine.loadRules(tradingRules);
		console.log(`[main] Loaded ${tradingRules.length} active trading rules from Convex`);
	} catch (error) {
		console.warn("[main] Failed to load trading rules, continuing without rules:", error);
		// Don't block startup - bot can function without rules
	}

	// Warmup historical data before starting runner
	// This ensures bot has sufficient data to make trading decisions immediately
	try {
		const { warmupHistoricalData } = await import("./market-data/historical-warmup");
		const activeSymbols = activeTickers.map(t => t.resolvedSymbol);
		const lookbackHours = config.historicalWarmupHours;
		
		console.log(`[main] Warming up historical data for ${activeSymbols.length} coins (${lookbackHours}h lookback)...`);
		const warmupResult = await warmupHistoricalData(activeSymbols, lookbackHours, 30000);
		
		if (warmupResult.success) {
			console.log(
				`[main] Historical warmup complete: ${warmupResult.coinsLoaded} coins, ` +
					`${warmupResult.totalCandles} candles, ${warmupResult.totalTrades} trades ` +
					`in ${warmupResult.durationMs}ms`,
			);
		} else {
			console.warn(
				`[main] Historical warmup completed with errors: ${warmupResult.errors.join('; ')}. ` +
					`Bot will continue with WebSocket data only.`,
			);
		}
	} catch (error) {
		console.warn("[main] Historical warmup failed, continuing with WebSocket-only:", error);
		// Don't block startup - bot can still function with WebSocket data
	}

	const runner = new LiveRunner({
		registry,
		cadences: {
			high: Number(process.env.HYPERLIQUID_HIGH_CADENCE_MS ?? "60000"),
			medium: Number(process.env.HYPERLIQUID_MEDIUM_CADENCE_MS ?? "300000"),
		},
		logHoldDecisions: true,
		enableLiveExecution,
	});

	runner.start();

	// Start historical data recorder for backtesting
	historicalRecorder.start();
	console.log("[main] Historical data recorder started");

	console.log(
		`Runner configured for ${
			activeTickers.length
				? activeTickers.map((ticker) => ticker.symbol).join(", ")
				: "no active tickers"
		} with max notional ${config.risk.maxNotional} and starting balance ${
			config.paperStartingBalance
		}`,
	);

	if (enableLiveExecution) {
		console.log("✓ Live execution ENABLED — orders will be sent to Hyperliquid.");
	} else if (hasLiveCredentials) {
		console.log(
			"⚠ Live execution credentials detected. enableLiveExecution remains FALSE by default.",
		);
		console.log(
			"   To place live orders, set HYPERLIQUID_ENABLE_EXECUTION=true and restart once you have reviewed risk limits.",
		);
	} else {
		console.log(
			"✗ Live execution DISABLED - set HYPERLIQUID_PRIVATE_KEY and HYPERLIQUID_WALLET_ADDRESS to enable",
		);
	}

	// Initialize bot control state (PAUSED - UI must click Start)
	// ALWAYS use existing sessionId from Convex - never create new one
	// This ensures consistency between bot process and UI
	const client = getConvexClient();
	const existingState = await client.query(api.botControl.state.getBotControlState, {});
	
	// Update botControl with current PID for process verification
	const currentPid = process.pid;
	const now = Date.now();
	
	if (!existingState || !existingState.sessionId) {
		// First time setup - create PAUSED state
		const sessionId = `session_${now}_${Math.random().toString(36).substr(2, 9)}`;
		await client.mutation(api.botControl.state.upsertState, {
			isRunning: false, // PAUSED - UI must click Start
			startedAt: now,
			stoppedAt: undefined,
			sessionId,
			pid: currentPid,
			lastHeartbeat: now,
		});
		console.log(`[BotControl] Bot initialized in PAUSED state - Session: ${sessionId}, PID: ${currentPid}`);
		console.log(`[BotControl] ⏸️  Waiting for UI to click Start button...`);
	} else {
		// ALWAYS preserve existing sessionId - never create new one
		// Update PID and heartbeat to indicate process is alive
		await client.mutation(api.botControl.state.upsertState, {
			isRunning: existingState.isRunning,
			startedAt: existingState.startedAt,
			stoppedAt: existingState.stoppedAt,
			sessionId: existingState.sessionId,
			pid: currentPid,
			lastHeartbeat: now,
		});
		
		if (existingState.isRunning) {
			// Convex says running - verify process matches (will be checked by live-runner)
			console.log(`[BotControl] Resuming with existing session: ${existingState.sessionId}, PID: ${currentPid}`);
			console.log(`[BotControl] Current state: RUNNING ▶️ - bot will execute trades`);
		} else {
			// Convex says paused - ensure we're paused
			console.log(`[BotControl] Resuming with existing session: ${existingState.sessionId}, PID: ${currentPid}`);
			console.log(`[BotControl] Current state: PAUSED ⏸️ - waiting for UI Start button...`);
		}
	}
	
	// Send periodic heartbeats to indicate process is alive
	setInterval(async () => {
		try {
			const currentState = await client.query(api.botControl.state.getBotControlState, {});
			if (currentState) {
				await client.mutation(api.botControl.state.upsertState, {
					isRunning: currentState.isRunning,
					startedAt: currentState.startedAt,
					stoppedAt: currentState.stoppedAt,
					sessionId: currentState.sessionId,
					pid: currentPid,
					lastHeartbeat: Date.now(),
				});
		}
		} catch (error) {
			console.error("[BotControl] Failed to send heartbeat:", error);
		}
	}, 10000); // Every 10 seconds

	// runner.start() already called above (line 128) - DO NOT call again

	// Handle graceful shutdown - sync Convex state before exiting
	// IMPORTANT: Only register these handlers ONCE, not multiple times
	let shutdownHandled = false;
	const handleShutdown = async (signal: string) => {
		if (shutdownHandled) {
			console.log(`[Shutdown] Already handling shutdown, ignoring ${signal}`);
			return;
		}
		shutdownHandled = true;
		
		console.log(`Received ${signal}, stopping runner...`);
		runner.stop();
		
		// Flush historical recorder
		try {
			await historicalRecorder.shutdown();
			console.log("[Shutdown] Historical recorder flushed");
		} catch (error) {
			console.error("[Shutdown] Failed to flush historical recorder:", error);
		}
		
		// Sync Convex state to stopped before releasing lock
		try {
			const currentState = await client.query(api.botControl.state.getBotControlState, {});
			if (currentState?.isRunning) {
				await client.mutation(api.botControl.state.upsertState, {
					isRunning: false,
					startedAt: currentState.startedAt,
					stoppedAt: Date.now(),
					sessionId: currentState.sessionId, // Preserve sessionId
				});
				console.log(`[BotControl] State synced to STOPPED on shutdown - Session: ${currentState.sessionId}`);
			}
		} catch (error) {
			console.error("[BotControl] Failed to sync state on shutdown:", error);
			// Continue shutdown even if sync fails
		}
		
		// Release lock AFTER syncing state
		instanceLock.release();
		
		// Small delay to ensure lock file is written before exit
		await new Promise(resolve => setTimeout(resolve, 100));
		process.exit(0);
	};
	
	process.on("SIGINT", () => void handleShutdown("SIGINT"));
	process.on("SIGTERM", () => void handleShutdown("SIGTERM"));
	
	// Periodic lock file verification to ensure it persists
	setInterval(() => {
		if (instanceLock.verifyLock && typeof instanceLock.verifyLock === 'function') {
			const isValid = instanceLock.verifyLock();
			if (!isValid) {
				console.warn("[InstanceLock] Lock file verification failed - lock file may have been removed");
				// Log warning but don't recreate - process should handle this gracefully
			}
		}
	}, 30000); // Check every 30 seconds
}

void main();
