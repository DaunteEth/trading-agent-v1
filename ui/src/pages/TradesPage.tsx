import React, { useState, useMemo } from 'react';
import { motion } from 'framer-motion';
import { Container } from '@/components/layout/Container';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/Select';
import { Button } from '@/components/ui/Button';
import { TradeTable } from '@/components/dashboard/TradeTable';
import { useTrades } from '@/hooks/useTrades';
import { useQuery } from 'convex/react';
import { api } from '@/lib/convex';
import { LoadingSpinner } from '@/components/common/LoadingSpinner';

export function TradesPage() {
	const [selectedCoin, setSelectedCoin] = useState<string>('all');
	const [currentPage, setCurrentPage] = useState(1);
	const [cursor, setCursor] = useState<string | null>(null);

	const trades = useTrades({
		limit: 50,
		cursor: currentPage > 1 ? (cursor ?? undefined) : undefined,
		coin: selectedCoin === 'all' ? undefined : selectedCoin,
	});
	
	// Fetch available coins reactively
	const tickersData = useQuery(api.tickers.listTickers.listTickers, {});
	const coins = React.useMemo(() => {
		if (!tickersData) return [];
		return [...new Set(tickersData.map((t: any) => t.symbol))].sort() as string[];
	}, [tickersData]);

	const sortedTrades = useMemo(() => {
		if (!trades.data?.trades) return [];

		// Sort by timestamp descending (newest first)
		const sorted = [...trades.data.trades].sort((a, b) => {
			return b.ts - a.ts; // Descending order
		});

		return sorted;
	}, [trades.data]);

	return (
		<Container className="py-6">
			<motion.div
				initial={{ opacity: 0, y: 20 }}
				animate={{ opacity: 1, y: 0 }}
				transition={{ duration: 0.3 }}
			>
				<Card>
					<CardHeader>
						<div className="flex items-center justify-between flex-wrap gap-4">
							<CardTitle>All Trades</CardTitle>
							<div className="flex items-center gap-4">
								<Select value={selectedCoin} onValueChange={setSelectedCoin}>
									<SelectTrigger className="w-[180px]">
										<SelectValue placeholder="All Coins" />
									</SelectTrigger>
									<SelectContent>
										<SelectItem value="all">All Coins</SelectItem>
										{coins.map((coin) => (
											<SelectItem key={coin} value={coin}>
												{coin}
											</SelectItem>
										))}
									</SelectContent>
								</Select>
							</div>
						</div>
					</CardHeader>
					<CardContent>
						{trades.loading ? (
							<LoadingSpinner />
						) : (
							<>
								<TradeTable trades={sortedTrades} />
								{trades.data && !trades.data.isDone && (
									<div className="flex items-center justify-center gap-4 mt-4">
										<Button
											variant="outline"
											onClick={() => setCurrentPage(Math.max(1, currentPage - 1))}
											disabled={currentPage === 1}
										>
											Previous
										</Button>
										<span className="text-sm text-muted-foreground">Page {currentPage}</span>
										<Button
											variant="outline"
											onClick={() => {
												setCurrentPage(currentPage + 1);
												setCursor(trades.data?.continueCursor || null);
											}}
											disabled={trades.data?.isDone || !trades.data?.continueCursor}
										>
											Next
										</Button>
									</div>
								)}
							</>
						)}
					</CardContent>
				</Card>
			</motion.div>
		</Container>
	);
}

