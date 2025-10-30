import { config as loadEnv } from "dotenv";
import { Runner } from "@openai/agents";
import { analysisAgent } from "../bot-core/agents/analysis-agent";

loadEnv({ path: ".env.local" });

async function main() {
	const runner = new Runner();

	const prompt = `Analyze the recent trading performance for all active pairs (BTC, ETH, SOL, BNB, SUI, LINK, ZEC, HYPE).

Review:
1. Win rates and realized P&L by coin
2. Stop-loss hit rates vs take-profit hit rates
3. Average realized risk/reward ratios
4. Performance in different volatility regimes

Based on your analysis, recommend strategy parameter adjustments. If you have HIGH confidence that changes will improve risk-adjusted returns by >10%, apply them immediately.`;

	const result = await runner.run(analysisAgent, prompt, { maxTurns: 5 });

	console.log("\n=== ANALYSIS AGENT OUTPUT ===");
	console.log(result.finalOutput);
	console.log("\n=== TOOL CALLS ===");
	console.log(JSON.stringify(result.toolCalls, null, 2));
}

main().catch(console.error);

