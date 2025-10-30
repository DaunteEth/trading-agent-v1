import { config as loadEnv } from 'dotenv';
import { ConvexHttpClient } from 'convex/browser';
import { api } from '../convex/_generated/api';

loadEnv({ path: '.env.local', override: false });

async function main() {
  const url = process.env.CONVEX_URL;
  if (!url) {
    throw new Error('CONVEX_URL is not defined');
  }
  const client = new ConvexHttpClient(url);
  const tradesResult = await client.query(api.trades.getRecentTrades.getRecentTrades, { limit: 20 });
  const trades = tradesResult.trades;
  console.log(JSON.stringify(trades, null, 2));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
