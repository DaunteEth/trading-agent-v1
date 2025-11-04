import { internalMutation } from "../_generated/server";

/**
 * Scheduled strategy analysis snapshot - runs every 6 hours
 * Note: The actual analysis agent runs externally via scripts/run-analysis-agent.ts
 * The live-runner already updates adaptive parameters after medium cadence trades
 * This cron logs a periodic analysis report for monitoring
 */
export const runStrategyAnalysis = internalMutation({
	args: {},
	handler: async (ctx) => {
		// Check if bot is running - only analyze when bot is active
		const botState = await ctx.db.query("botControl").first();
		if (!botState?.isRunning) {
			console.log("[StrategyAnalysis] Bot not running, skipping analysis");
			return;
		}
		
		// Query recent trades (last 6 hours) for current session
		const since = Date.now() - 6 * 60 * 60 * 1000;
		const sessionId = botState.sessionId;
		
		// Use pagination to fetch trades
		let trades: Array<{
			ts: number;
			coin: string;
			side: string;
			realizedPnl?: number;
			latencyMs: number;
			positionSizeAfter?: number;
		}> = [];
		let cursor: string | null = null;
		let isDone = false;

		while (!isDone) {
			let query = ctx.db
				.query("trades")
				.withIndex("by_ts", (q) => q.gte("ts", since));
			
			// Filter by sessionId if available
			if (sessionId) {
				const result = await query.order("desc").collect();
				const filtered = result.filter(t => t.sessionId === sessionId);
				trades.push(...filtered.slice(0, 200));
				isDone = true;
			} else {
				const result = await query.order("desc").paginate({ numItems: 200, cursor: cursor ?? null });
				trades.push(...result.page);
				cursor = result.continueCursor ?? null;
				isDone = result.isDone;
			}
		}

		// Only log if we have new trades
		if (trades.length < 5) {
			console.log(`[StrategyAnalysis] Insufficient trades (${trades.length} < 5), skipping`);
			return;
		}

		// Calculate metrics
		const wins = trades.filter((t) => (t.realizedPnl ?? 0) > 0).length;
		const losses = trades.filter((t) => (t.realizedPnl ?? 0) < 0).length;
		const pnl = trades.reduce((sum, t) => sum + (t.realizedPnl ?? 0), 0);
		const latencySum = trades.reduce((sum, t) => sum + t.latencyMs, 0);

		// Get per-coin breakdown
		const byCoin: Record<string, { trades: number; wins: number; losses: number; pnl: number }> = {};
		for (const trade of trades) {
			if (!byCoin[trade.coin]) {
				byCoin[trade.coin] = { trades: 0, wins: 0, losses: 0, pnl: 0 };
			}
			byCoin[trade.coin].trades++;
			byCoin[trade.coin].pnl += trade.realizedPnl ?? 0;
			if ((trade.realizedPnl ?? 0) > 0) byCoin[trade.coin].wins++;
			if ((trade.realizedPnl ?? 0) < 0) byCoin[trade.coin].losses++;
		}

		// Get latest bot state
		const latestState = await ctx.db.query("botState").order("desc").first();

		// Store analysis report
		await ctx.db.insert("analysisReports", {
			ts: Date.now(),
			period: "6h",
			metrics: {
				trades: trades.length,
				wins,
				losses,
				pnl,
				maxDrawdown: 0, // Computed elsewhere
				avgLatencyMs: trades.length > 0 ? latencySum / trades.length : 0,
				utilization: latestState && latestState.equity > 0 
					? Math.min(1, latestState.openRisk / latestState.equity) 
					: 0,
			},
			commentary: `Automated analysis: ${Object.keys(byCoin).length} pairs active, ${trades.length} trades (${wins}W/${losses}L, $${pnl.toFixed(2)} PnL)`,
		});

		console.log(`[StrategyAnalysis] Logged analysis: ${trades.length} trades across ${Object.keys(byCoin).length} pairs`);
		console.log(`[StrategyAnalysis] Performance: ${wins}W/${losses}L, $${pnl.toFixed(2)} PnL`);
		console.log(`[StrategyAnalysis] Breakdown:`, Object.entries(byCoin).map(([coin, stats]) => 
			`${coin}: ${stats.wins}W/${stats.losses}L ($${stats.pnl.toFixed(2)})`
		).join(', '));
	},
});
