import { useQuery } from 'convex/react';
import { api } from '@/lib/convex';

export function TickerBar() {
	// Query all active tickers
	const tickers = useQuery(api.tickers.listTickers.listTickers, {});
	const positions = useQuery(api.botState.getLatest.getLatest, {});

	const activeTickers = (tickers ?? []).filter((t) => t.active && t.listed);

	// Enrich with live prices from positions.markPrices
	const enriched = activeTickers.map((ticker) => ({
		symbol: ticker.symbol,
		displayName: ticker.displayName,
		lastPrice: positions?.markPrices?.[ticker.symbol] ?? 0,
		hasPosition: (positions?.positions?.[ticker.symbol]?.size ?? 0) > 0,
	}));

	if (enriched.length === 0) {
		return null;
	}

	return (
		<div className="flex items-center justify-between px-4 overflow-x-auto pb-1 border-b border-border">
			{enriched.map((item) => (
				<div
					key={item.symbol}
					className={`flex items-center gap-1.5 px-2 py-1 rounded ${
						item.hasPosition
							? 'bg-primary/10 border border-primary/30'
							: ''
					}`}
				>
					<span className="font-mono text-sm font-medium">{item.symbol}</span>
					<span className="text-xs text-muted-foreground">
						${item.lastPrice > 0
							? item.lastPrice >= 100000
								? item.lastPrice.toLocaleString('en-US', { maximumFractionDigits: 0, minimumFractionDigits: 0 })
								: item.lastPrice.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
							: '-.--'}
					</span>
				</div>
			))}
		</div>
	);
}

