import { useQuery } from 'convex/react';
import { api } from '@/lib/convex';

export function PairPerformance() {
	const tradeMetrics = useQuery(api.analytics.getTradeMetrics.getTradeMetrics, {});
	const positions = useQuery(api.botState.getLatest.getLatest, {});

	const loading = tradeMetrics === undefined || positions === undefined;
	const pairs = Object.entries(tradeMetrics?.byCoin ?? {});

	if (loading) {
		return <div className="text-xs text-muted-foreground">Loading...</div>;
	}

	if (pairs.length === 0) {
		return <div className="text-xs text-muted-foreground">No trade data available</div>;
	}

	return (
		<div className="text-xs">
			<table className="w-full">
				<thead className="text-muted-foreground border-b border-border">
					<tr>
						<th className="text-left py-1 px-2">Pair</th>
						<th className="text-right py-1 px-2">Trades</th>
						<th className="text-right py-1 px-2">Win%</th>
						<th className="text-right py-1 px-2">P&L</th>
						<th className="text-right py-1 px-2">Position</th>
					</tr>
				</thead>
				<tbody>
					{pairs.map(([coin, metrics]) => {
						const position = positions?.positions?.[coin];
						return (
							<tr key={coin} className="border-b border-border/50">
								<td className="py-1 px-2 font-mono font-medium">{coin}</td>
								<td className="text-right py-1 px-2">{metrics.trades}</td>
								<td className="text-right py-1 px-2">
									{(metrics.winRate * 100).toFixed(0)}%
								</td>
								<td className={`text-right py-1 px-2 ${metrics.realizedPnl >= 0 ? 'text-success' : 'text-error'}`}>
									${metrics.realizedPnl.toFixed(2)}
								</td>
								<td className="text-right py-1 px-2 text-muted-foreground">
									{position ? `${position.size.toFixed(4)} @ $${position.avgEntryPrice.toFixed(2)}` : '-'}
								</td>
							</tr>
						);
					})}
				</tbody>
			</table>
		</div>
	);
}

