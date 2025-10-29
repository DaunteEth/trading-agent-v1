import { createMarketDataService, marketState } from "../bot-core/market-data";

const coins = ["ETH", "BTC"];

const client = createMarketDataService(coins, {
  drain: {
    intervalMs: 100,
    batchSize: 50,
  },
});

setTimeout(() => {
  for (const coin of coins) {
    const quote = marketState.getQuote(coin);
    const prices = marketState.getPrices(coin).slice(-5);
    console.log(coin, { quote, pricesLength: prices.length, prices });
  }
  client.disconnect();
  process.exit(0);
}, 5000);
