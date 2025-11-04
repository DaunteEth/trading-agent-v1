import { useState } from 'react';
import { useQuery } from 'convex/react';
import { api } from '@/lib/convex';
import { Container } from '@/components/layout/Container';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { BacktestRunner } from '@/components/backtesting/BacktestRunner';
import { BacktestDetail } from '@/components/backtesting/BacktestDetail';

const PAIRS = ["BTC", "ETH", "SOL", "BNB", "SUI", "LINK", "ZEC", "HYPE"] as const;

export function BacktestingPage() {
	const [selectedCoin, setSelectedCoin] = useState<string | undefined>(undefined);
	const [selectedBacktestId, setSelectedBacktestId] = useState<string | null>(null);
	
	const backtests = useQuery(api.backtesting.listBacktests.listBacktests, {
		coin: selectedCoin,
		limit: 50,
	});

	const selectedBacktest = selectedBacktestId
		? useQuery(api.backtesting.getBacktest.getBacktest, { backtestId: selectedBacktestId })
		: null;

	if (backtests === undefined) {
		return (
			<Container className="py-4">
				<div className="text-sm text-muted-foreground">Loading backtests...</div>
			</Container>
		);
	}

	return (
		<Container className="py-4 space-y-4">
			<div className="flex items-center justify-between mb-4">
				<h1 className="text-2xl font-bold">Backtesting</h1>
				<div className="flex gap-2">
					<select
						value={selectedCoin ?? ''}
						onChange={(e) => setSelectedCoin(e.target.value || undefined)}
						className="px-3 py-1.5 text-sm border border-border rounded bg-background"
					>
						<option value="">All Coins</option>
						{PAIRS.map((coin) => (
							<option key={coin} value={coin}>
								{coin}
							</option>
						))}
					</select>
				</div>
			</div>

			<div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
				{/* Backtest Runner */}
				<div className="lg:col-span-1">
					<BacktestRunner />
				</div>

				{/* Backtest List */}
				<div className="lg:col-span-2 space-y-4">
					<Card>
						<CardHeader>
							<CardTitle className="text-base">
								Backtest Results ({backtests.length})
							</CardTitle>
						</CardHeader>
						<CardContent>
							{backtests.length === 0 ? (
								<div className="text-sm text-muted-foreground py-8 text-center">
									No backtest results found. Run a backtest to get started.
								</div>
							) : (
								<div className="space-y-2 max-h-[600px] overflow-y-auto">
									{backtests.map((backtest) => {
										const startDate = new Date(backtest.startDate);
										const endDate = new Date(backtest.endDate);
										const durationDays = Math.ceil(
											(endDate.getTime() - startDate.getTime()) / (1000 * 60 * 60 * 24)
										);
										const isSelected = selectedBacktestId === backtest.backtestId;

										return (
											<div
												key={backtest.backtestId}
												onClick={() => setSelectedBacktestId(
													isSelected ? null : backtest.backtestId
												)}
												className={`p-3 border rounded cursor-pointer transition-colors ${
													isSelected
														? 'border-primary bg-primary/5'
														: 'border-border hover:border-primary/50'
												}`}
											>
												<div className="flex items-center justify-between mb-2">
													<div className="flex items-center gap-2">
														<span className="font-mono font-semibold text-sm">
															{backtest.coin}
														</span>
														<Badge variant="outline" className="text-[10px]">
															{durationDays}d
														</Badge>
													</div>
													<Badge
														variant={backtest.metrics.totalPnl >= 0 ? "success" : "error"}
														className="text-xs"
													>
														${backtest.metrics.totalPnl.toFixed(2)}
													</Badge>
												</div>
												<div className="grid grid-cols-4 gap-2 text-xs text-muted-foreground">
													<div>
														<span className="font-medium">Trades:</span> {backtest.metrics.totalTrades}
													</div>
													<div>
														<span className="font-medium">Win Rate:</span>{' '}
														{(backtest.metrics.winRate * 100).toFixed(1)}%
													</div>
													<div>
														<span className="font-medium">Sharpe:</span>{' '}
														{backtest.metrics.sharpeRatio?.toFixed(2) ?? 'N/A'}
													</div>
													<div>
														<span className="font-medium">DD:</span> $
														{Math.abs(backtest.metrics.maxDrawdown).toFixed(2)}
													</div>
												</div>
												<div className="text-[10px] text-muted-foreground font-mono mt-1">
													{startDate.toLocaleDateString()} - {endDate.toLocaleDateString()}
												</div>
											</div>
										);
									})}
								</div>
							)}
						</CardContent>
					</Card>

					{/* Backtest Detail */}
					{selectedBacktest && (
						<BacktestDetail backtest={selectedBacktest} />
					)}
				</div>
			</div>
		</Container>
	);
}

