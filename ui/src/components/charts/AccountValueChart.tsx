import { useState } from 'react';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer } from 'recharts';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { useQuery } from 'convex/react';
import { api } from '@/lib/convex';
import { LoadingSpinner } from '@/components/common/LoadingSpinner';

interface ChartDataPoint {
	timestamp: number;
	equity: number;
	balance: number;
	openRisk: number;
}

export function AccountValueChart() {
	const [timeRange, setTimeRange] = useState<'24h' | '72h' | 'all'>('all');
	
	const config = useQuery(api.dashboard.getBotConfig.getBotConfig, {});
	
	const sinceTs = timeRange === '24h' 
		? Date.now() - 24 * 60 * 60 * 1000
		: timeRange === '72h'
		? Date.now() - 72 * 60 * 60 * 1000
		: undefined;

	const chartResult = useQuery(
		api.dashboard.getAccountValueHistory.getAccountValueHistory,
		{
			limit: 500,
			sinceTs,
		}
	);

	const loading = config === undefined || chartResult === undefined;
	
	let chartData: ChartDataPoint[] = [];
	if (chartResult?.data) {
		chartData = chartResult.data.sort((a: ChartDataPoint, b: ChartDataPoint) => a.timestamp - b.timestamp);
		
		// If no data but we have starting balance, add initial point
		if (chartData.length === 0 && config?.paperStartingBalance) {
			chartData = [{
				timestamp: Date.now() - 7 * 24 * 60 * 60 * 1000, // 7 days ago
				equity: config.paperStartingBalance,
				balance: config.paperStartingBalance,
				openRisk: 0,
			}];
		}
	}

	// Check if all data points are from the same day
	const isSameDay = chartData.length > 1 && (() => {
		const dates = chartData.map(d => new Date(d.timestamp).toDateString());
		return dates.every(d => d === dates[0]);
	})();

	const formatTime = (timestamp: number) => {
		const date = new Date(timestamp);
		if (timeRange === '24h' || isSameDay) {
			// Show time only when viewing 24h or all data is from same day
			return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
		} else if (timeRange === '72h') {
			// Show date + time for 72h view
			const dateStr = date.toLocaleDateString([], { month: 'short', day: 'numeric' });
			const timeStr = date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
			return `${dateStr} ${timeStr}`;
		}
		// Show date only for multi-day data
		return date.toLocaleDateString([], { month: 'short', day: 'numeric' });
	};

	return (
		<Card className="border-0 shadow-none">
			<CardHeader className="pb-2">
				<div className="flex items-center justify-between">
					<CardTitle className="text-base font-medium">Total Account Value</CardTitle>
					<div className="flex gap-1">
						<Button
							variant={timeRange === '24h' ? 'primary' : 'ghost'}
							size="xs"
							className="h-6 px-2 text-xs"
							onClick={() => setTimeRange('24h')}
						>
							24H
						</Button>
						<Button
							variant={timeRange === '72h' ? 'primary' : 'ghost'}
							size="xs"
							className="h-6 px-2 text-xs"
							onClick={() => setTimeRange('72h')}
						>
							72H
						</Button>
						<Button
							variant={timeRange === 'all' ? 'primary' : 'ghost'}
							size="xs"
							className="h-6 px-2 text-xs"
							onClick={() => setTimeRange('all')}
						>
							ALL
						</Button>
					</div>
				</div>
			</CardHeader>
			<CardContent className="pt-2 pb-4">
			{loading ? (
				<LoadingSpinner />
			) : chartData.length === 0 ? (
					<div className="flex flex-col items-center justify-center h-64 text-center">
						<div className="mb-4 text-4xl">📈</div>
						<h3 className="text-lg font-semibold mb-2">Chart Data Loading</h3>
						<p className="text-sm text-muted-foreground max-w-md">
							Account value history will appear here once trades are executed and portfolio state is tracked.
						</p>
					</div>
				) : (
					<>
						<ResponsiveContainer width="100%" height={400}>
							<LineChart data={chartData} margin={{ top: 10, right: 20, left: 10, bottom: 10 }}>
								<defs>
									<linearGradient id="equityGradient" x1="0" y1="0" x2="0" y2="1">
										<stop offset="5%" stopColor="rgb(59, 130, 246)" stopOpacity={0.3}/>
										<stop offset="95%" stopColor="rgb(59, 130, 246)" stopOpacity={0}/>
									</linearGradient>
								</defs>
								<CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" opacity={0.1} vertical={false} />
								<XAxis
									dataKey="timestamp"
									tickFormatter={formatTime}
									stroke="hsl(var(--border))"
									style={{ fontSize: '11px' }}
									tick={{ fill: 'hsl(var(--muted-foreground))' }}
									tickLine={false}
									axisLine={{ stroke: 'hsl(var(--border))' }}
									minTickGap={50}
									tickCount={6}
								/>
								<YAxis
									stroke="hsl(var(--border))"
									tickLine={false}
									axisLine={{ stroke: 'hsl(var(--border))' }}
									style={{ fontSize: '12px' }}
									tick={{ fill: 'hsl(var(--muted-foreground))' }}
									tickFormatter={(value) => `$${value.toFixed(2)}`}
									domain={[(dataMin: number) => Math.floor(dataMin - 5), (dataMax: number) => Math.ceil(dataMax + 5)]}
									width={70}
								/>
								<Tooltip
									contentStyle={{
										backgroundColor: 'hsl(var(--popover))',
										border: '1px solid hsl(var(--border))',
										borderRadius: '6px',
										boxShadow: '0 2px 8px rgba(0,0,0,0.15)',
										fontSize: '12px',
									}}
									labelFormatter={(value) => formatTime(value)}
									formatter={(value: number, name: string) => {
										const formatted = `$${value.toFixed(2)}`;
										return [formatted, name === 'equity' ? 'Equity' : name === 'balance' ? 'Balance' : 'Open Risk'];
									}}
								/>
								<Legend 
									wrapperStyle={{ paddingTop: '10px', fontSize: '11px' }}
									iconType="line"
								/>
								<Line
									type="monotone"
									dataKey="equity"
									stroke="rgb(59, 130, 246)"
									strokeWidth={2.5}
									name="Equity"
									dot={false}
									activeDot={{ r: 5, strokeWidth: 2 }}
									fill="url(#equityGradient)"
								/>
								<Line
									type="monotone"
									dataKey="balance"
									stroke="rgb(139, 92, 246)"
									strokeWidth={2}
									name="Balance"
									dot={false}
									strokeDasharray="4 4"
								/>
								<Line
									type="monotone"
									dataKey="openRisk"
									stroke="rgb(239, 68, 68)"
									strokeWidth={1.5}
									name="Open Risk"
									dot={false}
									strokeDasharray="2 3"
									opacity={0.8}
								/>
							</LineChart>
						</ResponsiveContainer>
						<div className="flex gap-4 mt-4 text-xs text-muted-foreground justify-center">
							<div className="flex items-center gap-1.5">
								<div className="w-2.5 h-2.5 rounded-full bg-[rgb(59,130,246)]" />
								<span>Equity</span>
							</div>
							<div className="flex items-center gap-1.5">
								<div className="w-2.5 h-2.5 rounded-full bg-[rgb(139,92,246)]" />
								<span>Balance</span>
							</div>
							<div className="flex items-center gap-1.5">
								<div className="w-2.5 h-2.5 rounded-full bg-[rgb(239,68,68)]" />
								<span>Open Risk</span>
							</div>
						</div>
					</>
				)}
			</CardContent>
		</Card>
	);
}

