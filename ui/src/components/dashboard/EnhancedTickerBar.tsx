import { useQuery } from 'convex/react';
import { api } from '@/lib/convex';

const PAIRS = ['BTC', 'ETH', 'SOL', 'BNB', 'SUI', 'LINK', 'ZEC', 'HYPE'] as const;

export function EnhancedTickerBar() {
	// Get live prices from botState
	const livePrices = useQuery(api.market.getLivePrices.getLivePrices, {});

	return (
		<div className="flex items-center justify-between gap-2 w-full px-1">
			{PAIRS.map((coin) => {
				const price = livePrices?.prices?.[coin] ?? 0;

				return (
					<div 
						key={coin} 
						className="flex-1 text-center px-2 py-1.5 border border-border rounded hover:border-primary/50 transition-colors bg-background/50"
					>
						<div className="space-y-0.5">
							{/* Coin Name */}
							<div className="font-mono font-bold text-[11px] text-muted-foreground">
								{coin}
							</div>
							
							{/* Price */}
							<div className="font-semibold text-xs">
								${price > 1000 
									? price.toLocaleString(undefined, { maximumFractionDigits: 0 }) 
									: price > 10 
										? price.toFixed(2) 
										: price.toFixed(5)}
							</div>
						</div>
					</div>
				);
			})}
		</div>
	);
}
