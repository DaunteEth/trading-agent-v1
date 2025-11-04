import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';

interface BacktestDetailProps {
	backtest: {
		backtestId: string;
		startDate: number;
		endDate: number;
		coin: string;
		strategyParams: string;
		metrics: {
			totalTrades: number;
			wins: number;
			losses: number;
			winRate: number;
			totalPnl: number;
			sharpeRatio?: number;
			maxDrawdown: number;
			avgTradePnl: number;
		};
		trades: Array<{
			timestamp: number;
			side: "buy" | "sell";
			price: number;
			size: number;
			pnl: number;
		}>;
		createdAt: number;
	};
}

export function BacktestDetail({ backtest }: BacktestDetailProps) {
	const startDate = new Date(backtest.startDate);
	const endDate = new Date(backtest.endDate);
	const durationDays = Math.ceil(
		(endDate.getTime() - startDate.getTime()) / (1000 * 60 * 60 * 24)
	);

	let strategyParams: Record<string, unknown> = {};
	try {
		strategyParams = JSON.parse(backtest.strategyParams);
	} catch {
		// Ignore parse errors
	}

	return (
		<Card>
			<CardHeader>
				<CardTitle className="text-base">
					Backtest Details: {backtest.coin}
				</CardTitle>
			</CardHeader>
			<CardContent className="space-y-4">
				{/* Period */}
				<div>
					<div className="text-xs font-medium mb-1">Period</div>
					<div className="text-sm text-muted-foreground">
						{startDate.toLocaleString()} - {endDate.toLocaleString()} ({durationDays} days)
					</div>
				</div>

				{/* Metrics */}
				<div>
					<div className="text-xs font-medium mb-2">Performance Metrics</div>
					<div className="grid grid-cols-2 gap-2 text-sm">
						<div>
							<span className="text-muted-foreground">Total P&L:</span>{' '}
							<Badge variant={backtest.metrics.totalPnl >= 0 ? "success" : "error"}>
								${backtest.metrics.totalPnl.toFixed(2)}
							</Badge>
						</div>
						<div>
							<span className="text-muted-foreground">Win Rate:</span>{' '}
							{(backtest.metrics.winRate * 100).toFixed(1)}%
						</div>
						<div>
							<span className="text-muted-foreground">Total Trades:</span>{' '}
							{backtest.metrics.totalTrades}
						</div>
						<div>
							<span className="text-muted-foreground">Wins / Losses:</span>{' '}
							{backtest.metrics.wins} / {backtest.metrics.losses}
						</div>
						<div>
							<span className="text-muted-foreground">Avg Trade P&L:</span>{' '}
							${backtest.metrics.avgTradePnl.toFixed(2)}
						</div>
						<div>
							<span className="text-muted-foreground">Max Drawdown:</span>{' '}
							${Math.abs(backtest.metrics.maxDrawdown).toFixed(2)}
						</div>
						{backtest.metrics.sharpeRatio !== undefined && (
							<div>
								<span className="text-muted-foreground">Sharpe Ratio:</span>{' '}
								{backtest.metrics.sharpeRatio.toFixed(2)}
							</div>
						)}
					</div>
				</div>

				{/* Strategy Parameters */}
				{Object.keys(strategyParams).length > 0 && (
					<div>
						<div className="text-xs font-medium mb-2">Strategy Parameters</div>
						<div className="text-xs font-mono bg-muted p-2 rounded max-h-32 overflow-y-auto">
							<pre>{JSON.stringify(strategyParams, null, 2)}</pre>
						</div>
					</div>
				)}

				{/* Recent Trades */}
				<div>
					<div className="text-xs font-medium mb-2">
						Recent Trades ({backtest.trades.length} total)
					</div>
					<div className="max-h-64 overflow-y-auto space-y-1">
						{backtest.trades.slice(-20).map((trade, idx) => (
							<div
								key={idx}
								className="flex items-center justify-between text-xs p-1.5 border border-border rounded"
							>
								<div className="flex items-center gap-2">
									<Badge
										variant={trade.side === "buy" ? "success" : "error"}
										className="text-[10px]"
									>
										{trade.side.toUpperCase()}
									</Badge>
									<span className="font-mono">{trade.size.toFixed(4)}</span>
									<span className="text-muted-foreground">@</span>
									<span className="font-mono">${trade.price.toFixed(2)}</span>
								</div>
								<div className="flex items-center gap-2">
									<span className="text-muted-foreground text-[10px]">
										{new Date(trade.timestamp).toLocaleString()}
									</span>
									<Badge
										variant={trade.pnl >= 0 ? "success" : "error"}
										className="text-[10px]"
									>
										${trade.pnl.toFixed(2)}
									</Badge>
								</div>
							</div>
						))}
					</div>
				</div>
			</CardContent>
		</Card>
	);
}

