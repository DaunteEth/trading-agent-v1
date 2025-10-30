import { config } from "./lib/config";
import { TickerRegistry } from "./lib/tickers";
import { LiveRunner } from "./live-runner";

async function main() {
	console.log("Starting Hyperliquid live runner...");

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

	// Initialize portfolio state before starting runner to prevent startup errors
	try {
		const { ensurePortfolioHydrated } = await import("./execution/executor");
		await ensurePortfolioHydrated(true); // Force initialization
		console.log("Portfolio state initialized successfully");
	} catch (error) {
		console.warn("Failed to initialize portfolio state, continuing with defaults:", error);
		// Don't block startup - executor will use default values
	}

	const runner = new LiveRunner({
		registry,
		cadences: {
			high: Number(process.env.HYPERLIQUID_HIGH_CADENCE_MS ?? "1000"),
			medium: Number(process.env.HYPERLIQUID_MEDIUM_CADENCE_MS ?? "300000"),
		},
		logHoldDecisions: true,
		enableLiveExecution,
	});

	runner.start();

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

	process.on("SIGINT", () => {
		console.log("Received SIGINT, stopping runner...");
		runner.stop();
		process.exit(0);
	});
}

void main();
