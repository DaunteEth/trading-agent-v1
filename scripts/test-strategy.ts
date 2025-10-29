import { createMarketDataService, marketState } from "../bot-core/market-data";
import { computeStrategySnapshot } from "../bot-core/strategy/tools";

const coins = ["ETH", "BTC"];
console.log("🔌 Connecting to live Hyperliquid feed...\n");

createMarketDataService(coins, {
	drain: { intervalMs: 100, batchSize: 50 },
});

// Log market state every 2 seconds
let iteration = 0;
const monitorInterval = setInterval(() => {
	iteration++;
	console.log(`\n📊 Snapshot #${iteration} (${new Date().toISOString()})`);

	for (const coin of coins) {
		const prices = marketState.getPrices(coin);
		const quote = marketState.getQuote(coin);

		if (prices.length < 2) {
			console.log(`  ${coin}: Waiting for data... (${prices.length} prices)`);
			continue;
		}

		const recentPrices = prices.slice(-10);
		const oldPrice = prices[0];
		const newPrice = prices.at(-1) ?? 0;
		const priceChange = ((newPrice - oldPrice) / oldPrice) * 100;

		// Calculate momentum over different windows
		const snapshot = computeStrategySnapshot({
			priceHistory: prices,
			timestamps: marketState.getTimestamps(coin),
			cooldownUntil: null,
			positionSize: 0,
		});

		console.log(`  ${coin}:`);
		console.log(
			`    Prices: ${recentPrices.length} total | Range: ${Math.min(...recentPrices).toFixed(2)} - ${Math.max(...recentPrices).toFixed(2)}`,
		);
		console.log(
			`    Current: ${newPrice.toFixed(2)} | 1min change: ${priceChange.toFixed(3)}%`,
		);
		console.log(
			`    Bid/Ask: ${quote?.bid?.toFixed(2) ?? "n/a"} / ${quote?.ask?.toFixed(2) ?? "n/a"} | Spread: ${quote?.spreadBps?.toFixed(1) ?? "n/a"}bps`,
		);
		console.log(
			`    Strategy: signal=${snapshot.signal} momentum=${snapshot.momentumScore.toFixed(4)} volatility=${snapshot.volatility.toFixed(4)} confidence=${snapshot.confidence.toFixed(2)}`,
		);
		if (snapshot.notes) {
			console.log(`    Notes: ${snapshot.notes}`);
		}
		console.log(
			`    Status: ${snapshot.cooldownActive ? "🔒 COOLDOWN" : "✅ READY"}`,
		);
	}

	if (iteration >= 30) {
		clearInterval(monitorInterval);
		console.log("\n✅ Test complete. Exiting...");
		process.exit(0);
	}
}, 2000);

process.on("SIGINT", () => {
	clearInterval(monitorInterval);
	process.exit(0);
});
