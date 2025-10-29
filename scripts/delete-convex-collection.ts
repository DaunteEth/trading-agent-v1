import { config as loadEnv } from "dotenv";
async function clearTable(baseUrl: string, tableName: string) {
  const response = await fetch(`${baseUrl}/api/streaming_import/clear_tables`, {
    method: "PUT",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${process.env.CONVEX_DEPLOY_KEY ?? ""}`,
    },
    body: JSON.stringify({ tableNames: [tableName] }),
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Failed to clear table ${tableName}: ${response.status} ${text}`);
  }
}

async function main() {
  loadEnv({ path: ".env.local", override: false });
  const url = process.env.CONVEX_URL;
  if (!url) {
    throw new Error("CONVEX_URL must be defined");
  }

  const tables = process.argv.slice(2);
  if (tables.length === 0) {
    throw new Error("Usage: tsx scripts/delete-convex-collection.ts <table> [table...] ");
  }

  const baseUrl = url.replace(/\/$/, "");
  for (const table of tables) {
    await clearTable(baseUrl, table);
    console.log(`Cleared table: ${table}`);
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
