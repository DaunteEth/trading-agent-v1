import React, { useState } from 'react';
import { motion } from 'framer-motion';
import { Card, CardContent } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/Dialog';
import { cn } from '@/lib/utils';
import type { Trade } from '@/hooks/useTrades';

interface TradeTableProps {
	trades: Trade[];
	loading?: boolean;
	maxRows?: number;
}

export function TradeTable({ trades, loading, maxRows }: TradeTableProps) {
	const [selectedTrade, setSelectedTrade] = useState<Trade | null>(null);

	if (loading) {
		return (
			<Card>
				<CardContent className="p-0">
					<div className="overflow-x-auto max-h-[600px] overflow-y-auto">
						<table className="w-full min-w-[800px]">
							<thead className="sticky top-0 bg-background z-10">
								<tr className="border-b border-border">
									<th className="px-2 sm:px-4 py-3 text-left text-xs font-medium text-muted-foreground uppercase tracking-wider">Time</th>
									<th className="px-2 sm:px-4 py-3 text-left text-xs font-medium text-muted-foreground uppercase tracking-wider">Coin</th>
									<th className="px-2 sm:px-4 py-3 text-left text-xs font-medium text-muted-foreground uppercase tracking-wider">Side</th>
									<th className="px-2 sm:px-4 py-3 text-left text-xs font-medium text-muted-foreground uppercase tracking-wider">Size</th>
									<th className="px-2 sm:px-4 py-3 text-left text-xs font-medium text-muted-foreground uppercase tracking-wider">Price</th>
									<th className="px-2 sm:px-4 py-3 text-left text-xs font-medium text-muted-foreground uppercase tracking-wider">P&L</th>
									<th className="px-2 sm:px-4 py-3 text-left text-xs font-medium text-muted-foreground uppercase tracking-wider hidden sm:table-cell">Rationale</th>
								</tr>
							</thead>
							<tbody>
						{[...Array(5)].map((_, i) => (
									<tr key={i} className="border-b border-border">
										<td className="px-2 sm:px-4 py-3"><div className="h-4 bg-muted animate-pulse rounded w-24" /></td>
										<td className="px-2 sm:px-4 py-3"><div className="h-4 bg-muted animate-pulse rounded w-12" /></td>
										<td className="px-2 sm:px-4 py-3"><div className="h-4 bg-muted animate-pulse rounded w-12" /></td>
										<td className="px-2 sm:px-4 py-3"><div className="h-4 bg-muted animate-pulse rounded w-16" /></td>
										<td className="px-2 sm:px-4 py-3"><div className="h-4 bg-muted animate-pulse rounded w-16" /></td>
										<td className="px-2 sm:px-4 py-3"><div className="h-4 bg-muted animate-pulse rounded w-16" /></td>
										<td className="px-2 sm:px-4 py-3 hidden sm:table-cell"><div className="h-4 bg-muted animate-pulse rounded w-32" /></td>
									</tr>
								))}
							</tbody>
						</table>
					</div>
				</CardContent>
			</Card>
		);
	}

	const displayTrades = maxRows ? trades.slice(0, maxRows) : trades;

	return (
		<>
			<Card>
				<CardContent className="p-0">
					<div className="overflow-x-auto max-h-[600px] overflow-y-auto">
						<table className="w-full min-w-[800px]">
							<thead className="sticky top-0 bg-background z-10">
								<tr className="border-b border-border">
									<th className="px-2 sm:px-4 py-3 text-left text-xs font-medium text-muted-foreground uppercase tracking-wider">Time</th>
									<th className="px-2 sm:px-4 py-3 text-left text-xs font-medium text-muted-foreground uppercase tracking-wider">Coin</th>
									<th className="px-2 sm:px-4 py-3 text-left text-xs font-medium text-muted-foreground uppercase tracking-wider">Side</th>
									<th className="px-2 sm:px-4 py-3 text-left text-xs font-medium text-muted-foreground uppercase tracking-wider">Size</th>
									<th className="px-2 sm:px-4 py-3 text-left text-xs font-medium text-muted-foreground uppercase tracking-wider">Price</th>
									<th className="px-2 sm:px-4 py-3 text-left text-xs font-medium text-muted-foreground uppercase tracking-wider">P&L</th>
									<th className="px-2 sm:px-4 py-3 text-left text-xs font-medium text-muted-foreground uppercase tracking-wider hidden sm:table-cell">Rationale</th>
								</tr>
							</thead>
							<tbody>
								{displayTrades.map((trade, index) => {
									const pnl = trade.realizedPnl || 0;
									const pnlClass = pnl >= 0 ? 'text-success' : 'text-error';
									const pnlText = pnl >= 0 ? `+$${pnl.toFixed(2)}` : `-$${Math.abs(pnl).toFixed(2)}`;
									const date = new Date(trade.ts).toLocaleString();
									const rationalePreview = trade.rationale.substring(0, 60) + (trade.rationale.length > 60 ? '...' : '');

									return (
										<motion.tr
											key={trade._id}
											initial={{ opacity: 0, y: 10 }}
											animate={{ opacity: 1, y: 0 }}
											transition={{ delay: index * 0.05 }}
											className="border-b border-border hover:bg-muted/50 transition-colors cursor-pointer"
											onClick={() => setSelectedTrade(trade)}
										>
											<td className="px-2 sm:px-4 py-3 text-xs sm:text-sm">{date}</td>
											<td className="px-2 sm:px-4 py-3 text-xs sm:text-sm font-medium">{trade.coin}</td>
											<td className="px-2 sm:px-4 py-3">
												<Badge variant={trade.side === 'buy' ? 'success' : 'error'}>
													{trade.side.toUpperCase()}
												</Badge>
											</td>
											<td className="px-2 sm:px-4 py-3 text-xs sm:text-sm">{trade.size.toFixed(4)}</td>
											<td className="px-2 sm:px-4 py-3 text-xs sm:text-sm">${trade.fillPrice.toFixed(2)}</td>
											<td className={cn('px-2 sm:px-4 py-3 text-xs sm:text-sm font-semibold', pnlClass)}>{pnlText}</td>
											<td className="px-2 sm:px-4 py-3 text-xs sm:text-sm text-muted-foreground underline hidden sm:table-cell">{rationalePreview}</td>
										</motion.tr>
									);
								})}
							</tbody>
						</table>
						{displayTrades.length === 0 && (
							<div className="p-12 text-center">
								<div className="max-w-md mx-auto">
									<div className="mb-4 text-4xl">📊</div>
									<h3 className="text-lg font-semibold mb-2">No Trades Yet</h3>
									<p className="text-sm text-muted-foreground mb-4">
										The trading bot is analyzing market conditions and waiting for optimal entry signals that meet risk/reward criteria.
									</p>
									<p className="text-xs text-muted-foreground">
										Trades will appear here automatically once executed.
									</p>
								</div>
							</div>
						)}
					</div>
				</CardContent>
			</Card>

			<Dialog open={!!selectedTrade} onOpenChange={() => setSelectedTrade(null)}>
				<DialogContent className="max-w-2xl max-h-[80vh] overflow-y-auto">
					<DialogHeader>
						<DialogTitle>Trade Rationale</DialogTitle>
					</DialogHeader>
					{selectedTrade && (
						<div className="mt-4">
							<div className="space-y-2 mb-4 text-sm">
								<div><strong>Coin:</strong> {selectedTrade.coin}</div>
								<div><strong>Side:</strong> {selectedTrade.side.toUpperCase()}</div>
								<div><strong>Size:</strong> {selectedTrade.size.toFixed(4)}</div>
								<div><strong>Price:</strong> ${selectedTrade.fillPrice.toFixed(2)}</div>
								<div><strong>P&L:</strong> ${selectedTrade.realizedPnl.toFixed(2)}</div>
								<div><strong>Time:</strong> {new Date(selectedTrade.ts).toLocaleString()}</div>
							</div>
							<div className="border-t border-border pt-4">
								<pre className="whitespace-pre-wrap font-mono text-sm text-muted-foreground">
									{selectedTrade.rationale}
								</pre>
							</div>
						</div>
					)}
				</DialogContent>
			</Dialog>
		</>
	);
}

