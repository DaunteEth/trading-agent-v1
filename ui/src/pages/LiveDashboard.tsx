import { Container } from '@/components/layout/Container';
import { AccountValueChart } from '@/components/charts/AccountValueChart';
import { TradeDiagnostics } from '@/components/dashboard/TradeDiagnostics';
import { MetricCard } from '@/components/dashboard/MetricCard';
import { TickerBar } from '@/components/dashboard/TickerBar';
import { useMetrics } from '@/hooks/useMetrics';
import { usePositions } from '@/hooks/usePositions';
import { useStopTargetMetrics } from '@/hooks/useStopTargetMetrics';
import { useQuery } from 'convex/react';
import { api } from '@/lib/convex';

export function LiveDashboard() {
	const metrics = useMetrics();
	const positions = usePositions();
	const stopTargetMetrics = useStopTargetMetrics();
	const config = useQuery(api.dashboard.getBotConfig.getBotConfig, {});
	
	const startingBalance = config?.paperStartingBalance ?? null;

	const metricsData = metrics.data;
	const hasTrades = metricsData && metricsData.totalTrades > 0;
	const currentEquity = metricsData?.currentEquity ?? positions.data?.equity ?? startingBalance ?? 0;
	const pnlPercent = startingBalance && startingBalance > 0 
		? ((currentEquity - startingBalance) / startingBalance) * 100 
		: 0;

	return (
		<Container className="py-4 space-y-3">
			{/* Horizontal ticker bar like Alpha Arena */}
			<TickerBar />

			{/* Top Stats Bar - Compact */}
			<div className="flex items-center justify-between gap-2 text-xs border-b border-border pb-2">
				<div>
					<h1 className="text-2xl font-bold mb-1">Total Account Value</h1>
					<div className="flex items-baseline gap-3">
						<span className="text-3xl font-bold">
							${currentEquity.toFixed(2)}
						</span>
						{startingBalance && (
							<span className={`text-lg font-semibold ${pnlPercent >= 0 ? 'text-success' : 'text-error'}`}>
								{pnlPercent >= 0 ? '+' : ''}{pnlPercent.toFixed(2)}%
							</span>
						)}
					</div>
				</div>
				<div className="flex items-center gap-6 text-sm">
					{startingBalance && (
						<div>
							<span className="text-muted-foreground">Starting: </span>
							<span className="font-semibold">${startingBalance.toFixed(2)}</span>
						</div>
					)}
					<div>
						<span className="text-muted-foreground">Trades: </span>
						<span className="font-semibold">{metricsData?.totalTrades ?? 0}</span>
					</div>
					{hasTrades && metricsData && (
						<div>
							<span className="text-muted-foreground">Win Rate: </span>
							<span className="font-semibold">{(metricsData.winRate * 100).toFixed(1)}%</span>
						</div>
					)}
				</div>
			</div>

			{/* Stop/Target Metrics - Compact grid */}
			{stopTargetMetrics.data && stopTargetMetrics.data.totalExits > stopTargetMetrics.data.partialExits && (
				<div className="grid grid-cols-2 md:grid-cols-4 gap-2">
					<MetricCard
						label="Stop Hit Rate"
						value={stopTargetMetrics.data.stopHitRate 
							? `${(stopTargetMetrics.data.stopHitRate * 100).toFixed(1)}%` 
							: '-'}
						isNegative={stopTargetMetrics.data.stopHitRate > 0.5}
						loading={stopTargetMetrics.loading}
					/>
					<MetricCard
						label="Target Hit Rate"
						value={stopTargetMetrics.data.targetHitRate 
							? `${(stopTargetMetrics.data.targetHitRate * 100).toFixed(1)}%` 
							: '-'}
						isPositive={stopTargetMetrics.data.targetHitRate > 0.3}
						loading={stopTargetMetrics.loading}
					/>
					<MetricCard
						label="Avg Realized R:R"
						value={stopTargetMetrics.data.avgRealizedRR 
							? stopTargetMetrics.data.avgRealizedRR.toFixed(2) 
							: '-'}
						isPositive={stopTargetMetrics.data.avgRealizedRR > 0}
						isNegative={stopTargetMetrics.data.avgRealizedRR < 0}
						loading={stopTargetMetrics.loading}
					/>
					<MetricCard
						label="Complete Exits"
						value={stopTargetMetrics.data.totalExits - stopTargetMetrics.data.partialExits}
						loading={stopTargetMetrics.loading}
					/>
				</div>
			)}

			{/* Main Chart - Full width, minimal padding */}
			<AccountValueChart />

			{/* Trade Diagnostics - Only show when no trades */}
			{!hasTrades && <TradeDiagnostics />}
		</Container>
	);
}
