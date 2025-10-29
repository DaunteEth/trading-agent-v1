import { ConvexHttpClient } from "convex/browser";
import { config as loadEnv } from "dotenv";
import { api } from "../convex/_generated/api";

loadEnv({ path: ".env.local", override: false });
loadEnv();

function requireEnv(key: string): string {
	const value = process.env[key];
	if (!value) {
		throw new Error(`Missing required environment variable: ${key}`);
	}
	return value;
}

async function main() {
	const url = requireEnv("CONVEX_URL");
	const limit = Number(process.env.AGENT_RUNS_LIMIT ?? "10");

	const client = new ConvexHttpClient(url);
	const runs = await client.query(
		api.functions.agents.getAgentRuns.getAgentRuns,
		{ limit },
	);

	if (!runs.length) {
		console.log("No agent runs found.");
		return;
	}

	for (const run of runs) {
		console.log("\n=== Agent Run ===");
		console.log(`Run ID: ${run.runId}`);
		console.log(`Coin: ${run.coin}`);
		console.log(`Timestamp: ${new Date(run.timestamp).toISOString()}`);
		console.log(`Rationale: ${run.rationale}`);
		console.log(`Snapshot: ${run.snapshot}`);
		console.log("Tool Calls:");
		for (const call of run.toolCalls) {
			console.log(
				`  - ${call.name} (latency: ${call.latencyMs ?? 0} ms) payload=${call.payload}`,
			);
		}
	}
}

void main();
