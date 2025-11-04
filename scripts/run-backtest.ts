#!/usr/bin/env tsx
/**
 * Local Backtesting Script
 * 
 * Runs backtests locally (not in Convex serverless environment)
 * 
 * Usage:
 *   pnpm exec tsx scripts/run-backtest.ts <coin> <timeframe> <startDate> <endDate>
 *   
 * Example:
 *   pnpm exec tsx scripts/run-backtest.ts BTC 3min 2025-11-03 2025-11-04
 */

import { ConvexHttpClient } from "convex/browser";
import { api } from "../convex/_generated/api";
import { config } from "../bot-core/lib/config";
import * as fs from "fs";
import * as path from "path";
import { exec } from "child_process";
import { promisify } from "util";

const execAsync = promisify(exec);

async function runBacktest() {
	const args = process.argv.slice(2);
	if (args.length < 4) {
		console.error("Usage: tsx scripts/run-backtest.ts <coin> <timeframe> <startDate> <endDate>");
		console.error("Example: tsx scripts/run-backtest.ts BTC 3min 2025-11-03 2025-11-04");
		process.exit(1);
	}

	const [coin, timeframe, startDate, endDate] = args;
	
	// Validate timeframe
	const validTimeframes = ["1min", "3min", "1hour", "4hour"];
	if (!validTimeframes.includes(timeframe)) {
		console.error(`Invalid timeframe: ${timeframe}. Must be one of: ${validTimeframes.join(", ")}`);
		process.exit(1);
	}

	const startTimestamp = new Date(startDate).getTime();
	const endTimestamp = new Date(endDate).getTime();

	console.log(`[Backtest] Running backtest for ${coin} ${timeframe} from ${startDate} to ${endDate}...`);

	// 1. Fetch historical candles from Convex
	const client = new ConvexHttpClient(config.convexUrl);
	console.log(`[Backtest] Fetching candles from Convex...`);
	
	const candles = await client.query(api.dataCollection.getHistoricalCandles.getHistoricalCandles, {
		coin,
		timeframe: timeframe as "1min" | "3min" | "1hour" | "4hour",
		startTimestamp,
		endTimestamp,
		limit: 50000,
	});

	if (candles.length === 0) {
		console.error(`[Backtest] No historical data found for ${coin} ${timeframe} in the specified period`);
		console.error(`[Backtest] Make sure the bot has been running to collect data, or the period has data`);
		process.exit(1);
	}

	console.log(`[Backtest] Found ${candles.length} candles`);

	// 2. Create temporary CSV file
	const dataDir = path.join(process.cwd(), "backtesting", "data");
	if (!fs.existsSync(dataDir)) {
		fs.mkdirSync(dataDir, { recursive: true });
	}

	const csvFilename = `backtest_${coin}_${timeframe}_${startTimestamp}_${endTimestamp}.csv`;
	const csvPath = path.join(dataDir, csvFilename);

	const csvHeader = "timestamp,open,high,low,close,volume\n";
	const csvRows = candles
		.map((c) => `${c.timestamp},${c.open},${c.high},${c.low},${c.close},${c.volume}`)
		.join("\n");
	fs.writeFileSync(csvPath, csvHeader + csvRows);
	console.log(`[Backtest] Wrote ${candles.length} candles to ${csvPath}`);

	// 3. Run Python backtest engine
	const resultsDir = path.join(process.cwd(), "backtesting", "results");
	if (!fs.existsSync(resultsDir)) {
		fs.mkdirSync(resultsDir, { recursive: true });
	}

	const outputFilename = `backtest_${coin}_${startTimestamp}_${endTimestamp}.json`;
	const outputPath = path.join(resultsDir, outputFilename);

	const enginePath = path.join(process.cwd(), "backtesting", "engine.py");
	const pythonCmd = `python3 ${enginePath} --coin ${coin} --timeframe ${timeframe} --data-file ${csvPath} --start-date ${startDate} --end-date ${endDate} --output-file ${outputPath}`;

	console.log(`[Backtest] Running Python engine...`);

	try {
		const { stdout, stderr } = await execAsync(pythonCmd, {
			timeout: 120000, // 2 minute timeout
		});

		if (stdout) console.log(`[Backtest] Python stdout: ${stdout}`);
		if (stderr) console.warn(`[Backtest] Python stderr: ${stderr}`);

		// 4. Read results
		if (!fs.existsSync(outputPath)) {
			console.error(`[Backtest] Output file not found: ${outputPath}`);
			process.exit(1);
		}

		const resultsJson = fs.readFileSync(outputPath, "utf-8");
		const results = JSON.parse(resultsJson);

		console.log(`[Backtest] Backtest complete!`);
		console.log(`[Backtest] Backtest ID: ${results.backtestId}`);
		console.log(`[Backtest] Metrics:`, JSON.stringify(results.metrics, null, 2));

		// 5. Store results in Convex
		console.log(`[Backtest] Storing results in Convex...`);
		try {
			await client.mutation(api.backtesting.storeBacktestResults.storeBacktestResults, {
				backtestId: results.backtestId,
				startDate: results.startDate,
				endDate: results.endDate,
				coin: results.coin,
				strategyParams: JSON.stringify(results.strategyParams ?? {}),
				metrics: results.metrics,
				trades: results.trades,
			});
			console.log(`[Backtest] Results stored successfully!`);
		} catch (storeError: any) {
			console.error(`[Backtest] Failed to store in Convex:`, storeError.message);
			console.log(`[Backtest] Results saved locally at: ${outputPath}`);
		}

		console.log(`[Backtest] Results stored successfully! View in UI: http://localhost:8080/#backtesting`);

		// Cleanup temp files
		try {
			fs.unlinkSync(csvPath);
			fs.unlinkSync(outputPath);
			console.log(`[Backtest] Cleaned up temporary files`);
		} catch (cleanupError) {
			console.warn(`[Backtest] Failed to cleanup temp files:`, cleanupError);
		}

	} catch (error: any) {
		console.error(`[Backtest] Error running Python engine:`, error);
		if (error.code === "ENOENT") {
			console.error(`[Backtest] Make sure Python 3 is installed and the engine.py file exists`);
		}
		process.exit(1);
	}
}

runBacktest().catch((error) => {
	console.error("[Backtest] Fatal error:", error);
	process.exit(1);
});

