import React from 'react';
import { motion } from 'framer-motion';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { cn } from '@/lib/utils';

export interface Position {
	coin: string;
	size: number;
	avgEntryPrice: number;
	stopPrice?: number;
	targetPrice?: number;
	markPrice?: number;
	unrealizedPnl?: number;
	notional?: number;
}

interface PositionCardProps {
	position: Position;
}

export function PositionCard({ position }: PositionCardProps) {
	const unrealizedPnl = position.unrealizedPnl ?? 0;
	const isPositive = unrealizedPnl >= 0;
	const pnlText = unrealizedPnl >= 0 ? `+$${unrealizedPnl.toFixed(2)}` : `-$${Math.abs(unrealizedPnl).toFixed(2)}`;

	return (
		<motion.div
			initial={{ opacity: 0, scale: 0.95 }}
			animate={{ opacity: 1, scale: 1 }}
			transition={{ duration: 0.2 }}
		>
			<Card className="transition-all hover:shadow-md">
				<CardHeader className="pb-3">
					<div className="flex items-center justify-between">
						<CardTitle className="text-lg">{position.coin}</CardTitle>
						<span className="text-sm text-muted-foreground">{position.size.toFixed(4)}</span>
					</div>
				</CardHeader>
				<CardContent className="space-y-2">
					<div className="grid grid-cols-2 gap-2 text-sm">
						<div>
							<span className="text-muted-foreground">Entry:</span>
							<span className="ml-2 font-medium">${position.avgEntryPrice.toFixed(2)}</span>
						</div>
						<div>
							<span className="text-muted-foreground">Mark:</span>
							<span className="ml-2 font-medium">${position.markPrice?.toFixed(2) ?? 'N/A'}</span>
						</div>
						<div>
							<span className="text-muted-foreground">Stop:</span>
							<span className="ml-2 font-medium">{position.stopPrice ? `$${position.stopPrice.toFixed(2)}` : 'N/A'}</span>
						</div>
						<div>
							<span className="text-muted-foreground">Target:</span>
							<span className="ml-2 font-medium">{position.targetPrice ? `$${position.targetPrice.toFixed(2)}` : 'N/A'}</span>
						</div>
						<div>
							<span className="text-muted-foreground">Notional:</span>
							<span className="ml-2 font-medium">${position.notional?.toFixed(2) ?? '0.00'}</span>
						</div>
						<div>
							<span className="text-muted-foreground">Unrealized P&L:</span>
							<span className={cn('ml-2 font-bold', isPositive ? 'text-success' : 'text-error')}>
								{pnlText}
							</span>
						</div>
					</div>
				</CardContent>
			</Card>
		</motion.div>
	);
}

