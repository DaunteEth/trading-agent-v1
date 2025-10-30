import { config as loadEnv } from "dotenv";
import { ConvexHttpClient } from "convex/browser";
import { api } from "../convex/_generated/api";

async function main() {
  loadEnv({ path: ".env.local", override: false });
  const url = process.env.CONVEX_URL;
  if (!url) {
    throw new Error("CONVEX_URL must be defined");
  }

  const client = new ConvexHttpClient(url);
  const limit = Number(process.env.SUMMARY_LIMIT ?? "200");
  const tradesResult = await client.query(api.trades.getRecentTrades.getRecentTrades, {
    limit,
  });
  const trades = tradesResult.trades;

  const summary: Record<
    string,
    {
      realizedPnl: number;
      buys: number;
      sells: number;
      netSize: number;
    }
  > = {};
  let latestBalance = 0;
  let latestEquity = 0;

  for (const trade of trades) {
    const bucket = (summary[trade.coin] ??= {
      realizedPnl: 0,
      buys: 0,
      sells: 0,
      netSize: 0,
    });

    if (trade.side === "buy") {
      bucket.buys += trade.size;
      bucket.netSize += trade.size;
    } else {
      bucket.sells += trade.size;
      bucket.netSize -= trade.size;
      bucket.realizedPnl += trade.realizedPnl ?? 0;
    }

    latestBalance = trade.balanceAfter ?? latestBalance;
    latestEquity = trade.equityAfter ?? latestEquity;
  }

  if (latestBalance === 0 || latestEquity === 0) {
    try {
      const latestState = await client.query(
        api.botState.getLatest.getLatest,
        {},
      );
      if (latestState) {
        latestBalance = latestState.balance ?? latestBalance;
        latestEquity = latestState.equity ?? latestEquity;
      }
    } catch (error) {
      console.warn("Failed to load latest botState snapshot:", error);
    }
  }

  console.log(
    JSON.stringify(
      {
        markets: summary,
        latestBalance,
        latestEquity,
      },
      null,
      2,
    ),
  );
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
