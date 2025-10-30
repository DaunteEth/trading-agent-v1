import React from 'react';
import { motion } from 'framer-motion';
import { Container } from '@/components/layout/Container';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { useQuery } from 'convex/react';
import { api } from '@/lib/convex';
import { LoadingSpinner } from '@/components/common/LoadingSpinner';

interface BotConfig {
	strategy: {
		volatilityFloor: number;
		minRiskReward: number;
		minLotSize: number;
		minSamples: number;
		supportPercentile: number;
		resistancePercentile: number;
		minTradeNotional?: number;
		targetTradeNotional?: number;
	};
	risk: {
		maxOpenRiskFraction: number;
		maxNotional: number;
	};
	cadence: {
		high: number;
		medium: number;
	};
	paperStartingBalance: number;
}

export function ConfigPage() {
	const config = useQuery(api.dashboard.getBotConfig.getBotConfig, {});
	const loading = config === undefined;
	const error = null; // useQuery handles errors internally

	if (loading) {
		return (
			<Container className="py-6">
				<LoadingSpinner />
			</Container>
		);
	}

	if (error || !config) {
		return (
			<Container className="py-6">
				<Card>
					<CardContent className="p-6">
						<div className="text-error">Error loading configuration: {error?.message || 'Unknown error'}</div>
					</CardContent>
				</Card>
			</Container>
		);
	}

	return (
		<Container className="py-6">
			<motion.div
				initial={{ opacity: 0, y: 20 }}
				animate={{ opacity: 1, y: 0 }}
				transition={{ duration: 0.3 }}
			>
				<div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
					{/* Strategy Parameters */}
					<Card>
						<CardHeader>
							<CardTitle>Strategy Parameters</CardTitle>
						</CardHeader>
						<CardContent className="space-y-3">
							<div className="flex justify-between text-sm">
								<span className="text-muted-foreground">Volatility Floor:</span>
								<span className="font-medium">{config.strategy.volatilityFloor}</span>
							</div>
							<div className="flex justify-between text-sm">
								<span className="text-muted-foreground">Min Risk/Reward:</span>
								<span className="font-medium">{config.strategy.minRiskReward}</span>
							</div>
							<div className="flex justify-between text-sm">
								<span className="text-muted-foreground">Min Lot Size:</span>
								<span className="font-medium">{config.strategy.minLotSize}</span>
							</div>
							<div className="flex justify-between text-sm">
								<span className="text-muted-foreground">Min Samples:</span>
								<span className="font-medium">{config.strategy.minSamples}</span>
							</div>
							<div className="flex justify-between text-sm">
								<span className="text-muted-foreground">Support Percentile:</span>
								<span className="font-medium">{config.strategy.supportPercentile}</span>
							</div>
							<div className="flex justify-between text-sm">
								<span className="text-muted-foreground">Resistance Percentile:</span>
								<span className="font-medium">{config.strategy.resistancePercentile}</span>
							</div>
						</CardContent>
					</Card>

					{/* Risk Parameters */}
					<Card>
						<CardHeader>
							<CardTitle>Risk Parameters</CardTitle>
						</CardHeader>
						<CardContent className="space-y-3">
							<div className="flex justify-between text-sm">
								<span className="text-muted-foreground">Max Open Risk Fraction:</span>
								<span className="font-medium">{config.risk.maxOpenRiskFraction}</span>
							</div>
							<div className="flex justify-between text-sm">
								<span className="text-muted-foreground">Max Notional:</span>
								<span className="font-medium">${config.risk.maxNotional}</span>
							</div>
						</CardContent>
					</Card>

					{/* Cadence */}
					<Card>
						<CardHeader>
							<CardTitle>Cadence</CardTitle>
						</CardHeader>
						<CardContent className="space-y-3">
							<div className="flex justify-between text-sm">
								<span className="text-muted-foreground">High:</span>
								<span className="font-medium">{config.cadence.high}ms</span>
							</div>
							<div className="flex justify-between text-sm">
								<span className="text-muted-foreground">Medium:</span>
								<span className="font-medium">{config.cadence.medium}ms</span>
							</div>
						</CardContent>
					</Card>

					{/* Starting Balance */}
					<Card>
						<CardHeader>
							<CardTitle>Starting Balance</CardTitle>
						</CardHeader>
						<CardContent className="space-y-3">
							<div className="flex justify-between text-sm">
								<span className="text-muted-foreground">Paper Balance:</span>
								<span className="font-medium">${config.paperStartingBalance}</span>
							</div>
						</CardContent>
					</Card>
				</div>
			</motion.div>
		</Container>
	);
}

