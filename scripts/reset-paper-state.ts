import { config as loadEnv } from "dotenv";
import { ConvexHttpClient } from "convex/browser";
import { api } from "../convex/_generated/api";
import { resetPortfolioState } from "../bot-core/execution/executor";

async function clearWithStreamingImport(url: string, tables: string[]) {
  if (!process.env.CONVEX_DEPLOY_KEY) {
    return false;
  }

  const response = await fetch(`${url}/api/streaming_import/clear_tables`, {
    method: "PUT",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${process.env.CONVEX_DEPLOY_KEY}`,
    },
    body: JSON.stringify({ tableNames: tables }),
  });

  if (!response.ok) {
    console.warn(
      `Streaming import clear_tables failed (${response.status}): ${await response.text()}`,
    );
    return false;
  }
  return true;
}

function parseArgs() {
  const args = process.argv.slice(2);
  let balance: number | undefined;
  let force = false;
  let chunkSize: number | undefined;

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === "--force") {
      force = true;
    } else if (arg === "--balance") {
      const next = args[++i];
      if (!next) {
        throw new Error("--balance flag requires a numeric value");
      }
      balance = Number(next);
      if (Number.isNaN(balance)) {
        throw new Error(`Invalid balance value: ${next}`);
      }
    } else if (arg === "--chunk") {
      const next = args[++i];
      if (!next) {
        throw new Error("--chunk flag requires a numeric value");
      }
      chunkSize = Number(next);
      if (Number.isNaN(chunkSize) || chunkSize <= 0) {
        throw new Error(`Invalid chunk size: ${next}`);
      }
    } else {
      const parsed = Number(arg);
      if (Number.isNaN(parsed)) {
        throw new Error(`Unrecognized argument: ${arg}`);
      }
      balance = parsed;
    }
  }

  return { balance, force, chunkSize };
}

async function main() {
  loadEnv({ path: ".env.local", override: false });
  const url = process.env.CONVEX_URL;
  if (!url) {
    throw new Error("CONVEX_URL must be defined");
  }

  const { balance, force, chunkSize } = parseArgs();
  const tables = ["trades", "botState", "analysisReports", "cadenceSummaries", "agentRuns"];

  let clearedViaStreaming = false;
  if (force) {
    clearedViaStreaming = await clearWithStreamingImport(url, tables);
  }

  const client = new ConvexHttpClient(url);
  const aggregateCounts: Record<string, number> = {};
  let pendingTables = tables;
  let iterations = 0;
  let lastBalance = balance ?? 1_000;

  do {
    const result = await client.mutation(
      api.maintenance.resetPaperState.resetPaperState,
      {
        balance,
        tables: pendingTables,
        chunkSize,
      },
    );
    iterations += 1;
    lastBalance = result.balance;
    pendingTables = result.pendingTables;

    for (const [table, count] of Object.entries(result.clearedCounts)) {
      aggregateCounts[table] = (aggregateCounts[table] ?? 0) + count;
    }
  } while (pendingTables.length > 0);

  resetPortfolioState({ balance: lastBalance });

  console.log(
    JSON.stringify(
      {
        balance: lastBalance,
        clearedCounts: aggregateCounts,
        viaStreamingImport: clearedViaStreaming,
        iterations,
      },
      null,
      2,
    ),
  );
}

main().catch((error) => {
	console.error("reset-paper-state failed:", error);
	if (error && typeof error === "object" && "data" in error) {
		console.error("Convex error data:", (error as { data?: unknown }).data);
	}
	process.exitCode = 1;
});
