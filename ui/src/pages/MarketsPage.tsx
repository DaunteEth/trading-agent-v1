import { useState } from 'react';
import React from 'react';
import { Container } from '@/components/layout/Container';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/Select';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer } from 'recharts';
import { useQuery } from 'convex/react';
import { useCadenceDashboard } from '@/hooks/useCadenceDashboard';
import { api } from '@/lib/convex';
import { LoadingSpinner } from '@/components/common/LoadingSpinner';
import { Skeleton } from '@/components/ui/Skeleton';
import { PairPerformance } from '@/components/dashboard/PairPerformance';

export function MarketsPage() {
	const [selectedCoin, setSelectedCoin] = useState<string>('');

	const tickersData = useQuery(api.tickers.listTickers.listTickers, {});
	const agentRunsData = useQuery(api.agents.getAgentRuns.getAgentRuns, { limit: 50 });

	const tickers = tickersData ?? [];
	const agentRuns = agentRunsData ?? [];
	const loading = tickersData === undefined || agentRunsData === undefined;

	// Set default coin if none selected - use useEffect to avoid calling setState during render
	React.useEffect(() => {
		if (!selectedCoin && tickers.length > 0) {
			setSelectedCoin(tickers[0].symbol);
		}
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [tickers.length]);

	const cadenceDashboard = useCadenceDashboard(selectedCoin || 'BTC', 60 * 60 * 1000);

	const cadenceChartData = cadenceDashboard.data
		? [
				{
					name: 'High Cadence',
					Decisions: cadenceDashboard.data.high.decisions,
					Holds: cadenceDashboard.data.high.holds,
				},
				{
					name: 'Medium Cadence',
					Decisions: cadenceDashboard.data.medium.decisions,
					Holds: cadenceDashboard.data.medium.holds,
				},
			]
		: [];

	return (
		<Container className="py-4 space-y-3">
			{/* Pair Performance Table */}
			<Card>
				<CardHeader className="pb-2">
					<CardTitle className="text-base font-medium">Pair Performance</CardTitle>
				</CardHeader>
				<CardContent className="pt-2 pb-3">
					<PairPerformance />
				</CardContent>
			</Card>

			{/* Active Tickers */}
			<Card>
				<CardHeader className="pb-2">
					<CardTitle className="text-base font-medium">Active Tickers</CardTitle>
				</CardHeader>
				<CardContent className="pt-2 pb-3">
					{loading ? (
						<div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-8 gap-2">
							{[...Array(8)].map((_, i) => (
								<Skeleton key={i} className="h-16" />
							))}
						</div>
					) : (
						<div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-8 gap-2">
							{tickers.map((ticker) => (
								<Card key={ticker._id} className="border-l-2 border-l-primary">
									<CardContent className="p-2">
										<div className="flex items-center justify-between mb-1">
											<span className="font-mono text-sm font-bold">{ticker.symbol}</span>
											<Badge variant={ticker.active ? 'success' : 'outline'} className="text-[10px] px-1 py-0">
												{ticker.active ? '✓' : '✗'}
											</Badge>
										</div>
										<div className="text-[10px] text-muted-foreground">
											{ticker.allowTrading ? 'Trading' : 'Watch-only'}
										</div>
									</CardContent>
								</Card>
							))}
						</div>
					)}
				</CardContent>
			</Card>

			{/* Cadence Performance Chart */}
			<Card>
				<CardHeader className="pb-2">
					<div className="flex items-center justify-between">
						<CardTitle className="text-base font-medium">Cadence Performance</CardTitle>
							<Select value={selectedCoin} onValueChange={setSelectedCoin}>
								<SelectTrigger className="w-[180px]">
									<SelectValue placeholder="Select Coin" />
								</SelectTrigger>
								<SelectContent>
									{tickers.map((ticker) => (
										<SelectItem key={ticker.symbol} value={ticker.symbol}>
											{ticker.symbol}
										</SelectItem>
									))}
								</SelectContent>
							</Select>
						</div>
					</CardHeader>
					<CardContent>
						{cadenceDashboard.loading ? (
							<LoadingSpinner />
						) : cadenceDashboard.data ? (
							<>
								<ResponsiveContainer width="100%" height={350}>
									<BarChart data={cadenceChartData}>
										<CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
										<XAxis dataKey="name" stroke="hsl(var(--muted-foreground))" />
										<YAxis stroke="hsl(var(--muted-foreground))" />
										<Tooltip
											contentStyle={{
												backgroundColor: 'hsl(var(--card))',
												border: '1px solid hsl(var(--border))',
												borderRadius: '8px',
											}}
										/>
										<Legend />
										<Bar dataKey="Decisions" fill="#10b981" />
										<Bar dataKey="Holds" fill="#666" />
									</BarChart>
								</ResponsiveContainer>
								<div className="mt-4 text-sm text-muted-foreground">
									<div>High Cadence Backpressure: {cadenceDashboard.data.high.backpressure.level}</div>
									<div>Medium Cadence Backpressure: {cadenceDashboard.data.medium.backpressure.level}</div>
								</div>
							</>
						) : (
							<div className="flex items-center justify-center h-64 text-muted-foreground">
								No data available
							</div>
						)}
					</CardContent>
				</Card>

			{/* Recent Agent Runs */}
			<Card>
				<CardHeader className="pb-2">
					<CardTitle className="text-base font-medium">Recent Agent Runs</CardTitle>
				</CardHeader>
				<CardContent className="pt-2 pb-3">
						<div className="overflow-x-auto">
							<table className="w-full text-xs">
								<thead>
									<tr className="border-b border-border">
										<th className="px-2 py-1 text-left text-[10px] font-medium text-muted-foreground uppercase">Time</th>
										<th className="px-2 py-1 text-left text-[10px] font-medium text-muted-foreground uppercase">Coin</th>
										<th className="px-2 py-1 text-left text-[10px] font-medium text-muted-foreground uppercase">Cadence</th>
										<th className="px-2 py-1 text-left text-[10px] font-medium text-muted-foreground uppercase">Decision</th>
										<th className="px-2 py-1 text-left text-[10px] font-medium text-muted-foreground uppercase">Rationale</th>
									</tr>
								</thead>
								<tbody>
									{agentRuns.map((run) => {
										let snapshot: any = {};
										try {
											snapshot = JSON.parse(run.snapshot || '{}');
										} catch {}
										const cadence = snapshot.cadence || 'unknown';
										const decision = run.rationale.includes('BUY') ? 'BUY' :
											run.rationale.includes('SELL') ? 'SELL' : 'HOLD';
										const decisionVariant = decision === 'BUY' ? 'success' :
											decision === 'SELL' ? 'error' : 'outline';
										const rationalePreview = run.rationale.substring(0, 60) + (run.rationale.length > 60 ? '...' : '');

										return (
											<tr
												key={run._id}
												className="border-b border-border/50 hover:bg-muted/50"
											>
												<td className="px-2 py-1">{new Date(run.timestamp).toLocaleTimeString()}</td>
												<td className="px-2 py-1 font-mono font-medium">{run.coin}</td>
												<td className="px-2 py-1">{cadence}</td>
												<td className="px-2 py-1">
													<Badge variant={decisionVariant as any} className="text-[10px] px-1 py-0">{decision}</Badge>
												</td>
												<td className="px-2 py-1 text-muted-foreground">{rationalePreview}</td>
											</tr>
										);
									})}
								</tbody>
							</table>
							{agentRuns.length === 0 && (
								<div className="p-4 text-center text-xs text-muted-foreground">
									No agent runs found
								</div>
							)}
						</div>
					</CardContent>
				</Card>
		</Container>
	);
}

