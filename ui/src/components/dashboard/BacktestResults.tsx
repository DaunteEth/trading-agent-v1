import { useQuery } from 'convex/react';
import { api } from '@/lib/convex';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';

/**
 * Backtest Results Component
 * Displays historical backtest results stored in Convex
 */
export function BacktestResults() {
	const backtests = useQuery(api.backtesting.listBacktests.listBacktests, {
		limit: 10,
	});

	if (backtests === undefined) {
		return (
			<Card>
				<CardHeader>
					<CardTitle className="text-base">Backtest Results</CardTitle>
				</CardHeader>
				<CardContent>
					<div className="text-xs text-muted-foreground">Loading...</div>
				</CardContent>
			</Card>
		);
	}

	if (backtests.length === 0) {
		return (
			<Card>
				<CardHeader>
					<CardTitle className="text-base">Backtest Results</CardTitle>
				</CardHeader>
				<CardContent>
					<div className="text-xs text-muted-foreground">
						No backtest results available. Run backtests using the Python engine.
					</div>
				</CardContent>
			</Card>
		);
	}

	return (
		<Card>
			<CardHeader>
				<CardTitle className="text-base">Recent Backtests</CardTitle>
			</CardHeader>
			<CardContent>
				<div className="space-y-2">
					{backtests.map((backtest) => {
						const startDate = new Date(backtest.startDate);
						const endDate = new Date(backtest.endDate);
						const durationDays = Math.ceil((endDate.getTime() - startDate.getTime()) / (1000 * 60 * 60 * 24));
						
						return (
							<div
								key={backtest.backtestId}
								className="p-2 border border-border rounded text-xs space-y-1"
							>
								<div className="flex items-center justify-between">
									<div className="font-mono font-medium">{backtest.coin}</div>
									<Badge variant={backtest.metrics.totalPnl >= 0 ? "success" : "error"}>
										${backtest.metrics.totalPnl.toFixed(2)}
									</Badge>
								</div>
								<div className="grid grid-cols-2 gap-2 text-muted-foreground">
									<div>
										<span className="font-medium">Trades:</span> {backtest.metrics.totalTrades}
									</div>
									<div>
										<span className="font-medium">Win Rate:</span> {(backtest.metrics.winRate * 100).toFixed(1)}%
									</div>
									<div>
										<span className="font-medium">Duration:</span> {durationDays}d
									</div>
									<div>
										<span className="font-medium">Sharpe:</span>{' '}
										{backtest.metrics.sharpeRatio?.toFixed(2) ?? 'N/A'}
									</div>
								</div>
								<div className="text-[10px] text-muted-foreground font-mono">
									{startDate.toLocaleDateString()} - {endDate.toLocaleDateString()}
								</div>
							</div>
						);
					})}
				</div>
			</CardContent>
		</Card>
	);
}

