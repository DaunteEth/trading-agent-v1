import { useState } from 'react';
import { useAction } from 'convex/react';
import { api } from '@/lib/convex';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';

const PAIRS = ["BTC", "ETH", "SOL", "BNB", "SUI", "LINK", "ZEC", "HYPE"] as const;
const TIMEFRAMES = ["1min", "3min", "1hour", "4hour"] as const;

export function BacktestRunner() {
	const runAIBacktest = useAction(api.backtesting.runAIBacktest.runAIBacktest);
	
	const [coin, setCoin] = useState<string>("BTC");
	const [timeframe, setTimeframe] = useState<string>("3min");
	// Use yesterday and today by default (bot collects ~24h of data)
	const [startDate, setStartDate] = useState<string>(
		new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString().split('T')[0]
	);
	const [endDate, setEndDate] = useState<string>(
		new Date().toISOString().split('T')[0]
	);
	const [samplingFactor, setSamplingFactor] = useState<number>(10); // Decision every Nth candle
	const [running, setRunning] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const [success, setSuccess] = useState<string | null>(null);

	const handleRun = async () => {
		if (running) return;
		
		setRunning(true);
		setError(null);
		setSuccess(null);

		try {
			const startTimestamp = new Date(startDate).getTime();
			const endTimestamp = new Date(endDate).getTime();

			if (startTimestamp >= endTimestamp) {
				throw new Error("Start date must be before end date");
			}

			console.log(`[UI] Starting AI backtest for ${coin} ${timeframe}...`);

			const result = await runAIBacktest({
				coin,
				timeframe: timeframe as "1min" | "3min" | "1hour" | "4hour",
				startTimestamp,
				endTimestamp,
				samplingFactor,
			});

			if (result.success) {
				setSuccess(`Backtest completed! ${result.summary ?? ''}`);
				console.log(`[UI] Backtest success:`, result);
			} else {
				setError(result.error ?? "Backtest failed");
			}
		} catch (err) {
			const errorMsg = err instanceof Error ? err.message : "Unknown error";
			setError(errorMsg);
			console.error('[UI] Backtest error:', err);
		} finally {
			setRunning(false);
		}
	};

	return (
		<Card>
			<CardHeader>
				<CardTitle className="text-base">Run AI Backtest</CardTitle>
				<p className="text-xs text-muted-foreground mt-1">
					Test strategy using actual trading agent and historical data
				</p>
			</CardHeader>
			<CardContent className="space-y-4">
				<div className="grid grid-cols-2 gap-3">
					<div>
						<label className="block text-xs font-medium mb-1">Coin</label>
						<select
							value={coin}
							onChange={(e) => setCoin(e.target.value)}
							disabled={running}
							className="w-full px-3 py-1.5 text-sm border border-border rounded bg-background"
						>
							{PAIRS.map((pair) => (
								<option key={pair} value={pair}>
									{pair}
								</option>
							))}
						</select>
					</div>

					<div>
						<label className="block text-xs font-medium mb-1">Timeframe</label>
						<select
							value={timeframe}
							onChange={(e) => setTimeframe(e.target.value)}
							disabled={running}
							className="w-full px-3 py-1.5 text-sm border border-border rounded bg-background"
						>
							{TIMEFRAMES.map((tf) => (
								<option key={tf} value={tf}>
									{tf}
								</option>
							))}
						</select>
					</div>
				</div>

				<div className="grid grid-cols-2 gap-3">
					<div>
						<label className="block text-xs font-medium mb-1">Start Date</label>
						<input
							type="date"
							value={startDate}
							onChange={(e) => setStartDate(e.target.value)}
							disabled={running}
							className="w-full px-3 py-1.5 text-sm border border-border rounded bg-background"
						/>
					</div>

					<div>
						<label className="block text-xs font-medium mb-1">End Date</label>
						<input
							type="date"
							value={endDate}
							onChange={(e) => setEndDate(e.target.value)}
							disabled={running}
							className="w-full px-3 py-1.5 text-sm border border-border rounded bg-background"
						/>
					</div>
				</div>

				<div>
					<label className="block text-xs font-medium mb-1">Sampling Factor</label>
					<select
						value={samplingFactor}
						onChange={(e) => setSamplingFactor(Number(e.target.value))}
						disabled={running}
						className="w-full px-3 py-1.5 text-sm border border-border rounded bg-background"
					>
						<option value="5">Fast (every 5 candles)</option>
						<option value="10">Normal (every 10 candles)</option>
						<option value="20">Slow (every 20 candles)</option>
					</select>
					<p className="text-[10px] text-muted-foreground mt-1">
						Higher = faster backtest, fewer decisions
					</p>
				</div>

				{error && (
					<div className="p-2 text-xs text-error bg-error/10 border border-error/20 rounded">
						{error}
					</div>
				)}

				{success && (
					<div className="p-2 text-xs text-success bg-success/10 border border-success/20 rounded">
						{success}
					</div>
				)}

				<button
					onClick={handleRun}
					disabled={running}
					className="w-full px-4 py-2 text-sm font-medium text-primary-foreground bg-primary rounded hover:bg-primary/90 disabled:opacity-50 disabled:cursor-not-allowed"
				>
					{running ? "Running AI Backtest..." : "Run Backtest"}
				</button>

				<div className="text-[10px] text-muted-foreground space-y-1 border-t border-border/50 pt-3">
					<p><strong>How it works:</strong></p>
					<ul className="list-disc list-inside space-y-0.5 ml-2">
						<li>Uses the ACTUAL trading agent (same AI model as live trading)</li>
						<li>Applies same strategy configuration and adaptive parameters</li>
						<li>Respects all risk limits and rules</li>
						<li>Processes historical candles sequentially</li>
						<li>Results appear below when complete</li>
					</ul>
				</div>
			</CardContent>
		</Card>
	);
}
