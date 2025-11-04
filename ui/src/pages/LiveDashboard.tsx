import { Container } from '@/components/layout/Container';
import { AccountValueChart } from '@/components/charts/AccountValueChart';
import { DashboardCard } from '@/components/dashboard/DashboardCard';
import { PairPerformance } from '@/components/dashboard/PairPerformance';
import { TradeDiagnostics } from '@/components/dashboard/TradeDiagnostics';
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
	
	// Show loading state if config is still loading
	if (config === undefined) {
		return (
			<Container className="py-4 space-y-3">
				<div className="text-center text-muted-foreground">Loading configuration...</div>
			</Container>
		);
	}

	const metricsData = metrics.data;
	const hasTrades = metricsData && metricsData.totalTrades > 0;
	const currentEquity = metricsData?.currentEquity ?? positions.data?.equity ?? startingBalance ?? 0;
	const pnlPercent = startingBalance && startingBalance > 0 
		? ((currentEquity - startingBalance) / startingBalance) * 100 
		: 0;

	return (
		<Container className="py-4 space-y-3">

			{/* Compact Stats Bar */}
			<div className="flex items-center gap-6 text-xs border-b border-border pb-2">
				{startingBalance && (
					<div>
						<span className="text-muted-foreground">Starting: </span>
						<span className="font-semibold">${startingBalance.toFixed(2)}</span>
					</div>
				)}
				<div>
					
				</div>
				{hasTrades && metricsData && (
					<div>
						<span className="text-muted-foreground">Win Rate: </span>
						<span className="font-semibold">{(metricsData.winRate * 100).toFixed(1)}%</span>
					</div>
				)}
			</div>

			{/* Main Metrics Grid - Alpha Arena Style - Clickable Cards */}
			<div className="grid grid-cols-2 md:grid-cols-4 gap-2">
				<DashboardCard
					title="Balance"
					value={`$${(metricsData?.currentBalance ?? startingBalance ?? 0).toFixed(2)}`}
					tab="live"
					loading={metrics.loading}
				/>
				<DashboardCard
					title="Equity"
					value={`$${currentEquity.toFixed(2)}`}
					subtitle={pnlPercent !== 0 ? `${pnlPercent >= 0 ? '+' : ''}${pnlPercent.toFixed(2)}%` : undefined}
					isPositive={pnlPercent >= 0}
					isNegative={pnlPercent < 0}
					tab="live"
					loading={metrics.loading || positions.loading}
				/>
				<DashboardCard
					title="Open P&L"
					value={`$${((metricsData?.currentEquity ?? 0) - (metricsData?.currentBalance ?? startingBalance ?? 0)).toFixed(2)}`}
					isPositive={((metricsData?.currentEquity ?? 0) - (metricsData?.currentBalance ?? startingBalance ?? 0)) >= 0}
					isNegative={((metricsData?.currentEquity ?? 0) - (metricsData?.currentBalance ?? startingBalance ?? 0)) < 0}
					tab="trades"
					loading={metrics.loading}
				/>
				<DashboardCard
					title="Total Trades"
					value={metricsData?.totalTrades ?? 0}
					subtitle={hasTrades ? `${(metricsData.winRate * 100).toFixed(1)}% win rate` : undefined}
					tab="trades"
					loading={metrics.loading}
				/>
			</div>

			{/* Stop/Target Metrics - Compact grid */}
			{stopTargetMetrics.data && stopTargetMetrics.data.totalExits > stopTargetMetrics.data.partialExits && (
				<div className="grid grid-cols-2 md:grid-cols-4 gap-2">
					<DashboardCard
						title="Stop Hit Rate"
						value={stopTargetMetrics.data.stopHitRate 
							? `${(stopTargetMetrics.data.stopHitRate * 100).toFixed(1)}%` 
							: '-'}
						isNegative={stopTargetMetrics.data.stopHitRate > 0.5}
						tab="trades"
						loading={stopTargetMetrics.loading}
					/>
					<DashboardCard
						title="Target Hit Rate"
						value={stopTargetMetrics.data.targetHitRate 
							? `${(stopTargetMetrics.data.targetHitRate * 100).toFixed(1)}%` 
							: '-'}
						isPositive={stopTargetMetrics.data.targetHitRate > 0.3}
						tab="trades"
						loading={stopTargetMetrics.loading}
					/>
					<DashboardCard
						title="Realized R:R"
						value={stopTargetMetrics.data.avgRealizedRR 
							? stopTargetMetrics.data.avgRealizedRR.toFixed(2) 
							: '-'}
						isPositive={stopTargetMetrics.data.avgRealizedRR > 0}
						isNegative={stopTargetMetrics.data.avgRealizedRR < 0}
						tab="trades"
						loading={stopTargetMetrics.loading}
					/>
					<DashboardCard
						title="Complete Exits"
						value={stopTargetMetrics.data.totalExits - stopTargetMetrics.data.partialExits}
						tab="trades"
						loading={stopTargetMetrics.loading}
					/>
				</div>
			)}

			{/* Chart */}
			<AccountValueChart />

			{/* Bottom Grid - Pair Performance and Diagnostics */}
			<div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
				<div className="space-y-2">
					<h2 className="text-sm font-semibold text-muted-foreground">Pair Performance</h2>
					<div className="border border-border rounded p-2">
						<PairPerformance />
					</div>
				</div>
				<div className="space-y-2">
					<TradeDiagnostics />
				</div>
			</div>
		</Container>
	);
}
