import React from 'react';
import { motion } from 'framer-motion';
import { Card, CardContent, CardHeader } from '@/components/ui/Card';
import { cn } from '@/lib/utils';
import type { Trade } from '@/hooks/useTrades';

interface TopTradesCardProps {
	trade: Trade | null;
	type: 'win' | 'loss';
	loading?: boolean;
}

export function TopTradesCard({ trade, type, loading }: TopTradesCardProps) {
	const isWin = type === 'win';
	const borderColor = isWin ? 'border-success' : 'border-error';
	const valueColor = isWin ? 'text-success' : 'text-error';

	if (loading) {
		return (
			<Card className={cn('border-l-4', borderColor)}>
				<CardHeader>
					<div className="h-4 w-24 bg-muted animate-pulse rounded" />
				</CardHeader>
				<CardContent>
					<div className="h-8 w-32 bg-muted animate-pulse rounded mb-4" />
					<div className="space-y-2">
						{[...Array(5)].map((_, i) => (
							<div key={i} className="h-4 bg-muted animate-pulse rounded" />
						))}
					</div>
				</CardContent>
			</Card>
		);
	}

	if (!trade) {
		return (
			<Card className={cn('border-l-4', borderColor)}>
				<CardHeader>
					<span className="text-sm font-semibold uppercase text-muted-foreground">
						{isWin ? 'Best Win' : 'Worst Loss'}
					</span>
				</CardHeader>
				<CardContent>
					<div className={cn('text-3xl font-bold mb-4', valueColor)}>$0.00</div>
					<div className="text-sm text-muted-foreground text-center py-4">
						<div className="mb-2 text-2xl">📊</div>
						<p className="font-medium mb-1">No {isWin ? 'winning' : 'losing'} trades yet</p>
						<p className="text-xs">Waiting for trades to execute</p>
					</div>
				</CardContent>
			</Card>
		);
	}

	const pnl = trade.realizedPnl;
	const pnlText = pnl >= 0 ? `+$${pnl.toFixed(2)}` : `-$${Math.abs(pnl).toFixed(2)}`;
	const date = new Date(trade.ts).toLocaleString();

	return (
		<motion.div
			initial={{ opacity: 0, x: isWin ? -20 : 20 }}
			animate={{ opacity: 1, x: 0 }}
			transition={{ duration: 0.3 }}
		>
			<Card className={cn('border-l-4 transition-all hover:shadow-md', borderColor)}>
				<CardHeader>
					<span className="text-sm font-semibold uppercase text-muted-foreground">
						{isWin ? 'Best Win' : 'Worst Loss'}
					</span>
				</CardHeader>
				<CardContent>
					<div className={cn('text-3xl font-bold mb-4', valueColor)}>{pnlText}</div>
					<div className="space-y-2 text-sm border-t border-border pt-4">
						<div className="flex justify-between">
							<span className="text-muted-foreground">Coin:</span>
							<span className="font-medium">{trade.coin}</span>
						</div>
						<div className="flex justify-between">
							<span className="text-muted-foreground">Side:</span>
							<span className="font-medium uppercase">{trade.side}</span>
						</div>
						<div className="flex justify-between">
							<span className="text-muted-foreground">Size:</span>
							<span className="font-medium">{trade.size.toFixed(4)}</span>
						</div>
						<div className="flex justify-between">
							<span className="text-muted-foreground">Price:</span>
							<span className="font-medium">${trade.fillPrice.toFixed(2)}</span>
						</div>
						<div className="flex justify-between">
							<span className="text-muted-foreground">Time:</span>
							<span className="font-medium">{date}</span>
						</div>
					</div>
				</CardContent>
			</Card>
		</motion.div>
	);
}

