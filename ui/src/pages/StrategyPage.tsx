import { useQuery } from 'convex/react';
import { api } from '@/lib/convex';
import { Container } from '@/components/layout/Container';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';

const PAIRS = ["BTC", "ETH", "SOL", "BNB", "SUI", "LINK", "ZEC", "HYPE"] as const;

export function StrategyPage() {
	const config = useQuery(api.dashboard.getBotConfig.getBotConfig, {});
	
	// Get adaptive params for all pairs
	const adaptiveParamsQueries = PAIRS.map(coin => 
		useQuery(api.strategyParams.getLatestParams.getLatestParams, { coin })
	);
	
	const loading = config === undefined;

	return (
		<Container className="py-4 space-y-3">
			<h1 className="text-2xl font-bold mb-4">Strategy Parameters</h1>
			
			{/* Base Config */}
			<Card>
				<CardHeader className="pb-2">
					<CardTitle className="text-base">Base Configuration</CardTitle>
				</CardHeader>
				<CardContent className="text-sm space-y-1">
					<div className="grid grid-cols-2 gap-2">
						<div>Min Risk/Reward: {config?.strategy?.minRiskReward ?? '-'}</div>
						<div>Volatility Floor: {config?.strategy?.volatilityFloor ?? '-'}</div>
						<div>Support %ile: {config?.strategy?.supportPercentile ?? '-'}</div>
						<div>Resistance %ile: {config?.strategy?.resistancePercentile ?? '-'}</div>
						<div>Min Trade Notional: ${config?.strategy?.minTradeNotional ?? '-'}</div>
						<div>Target Trade Notional: ${config?.strategy?.targetTradeNotional ?? '-'}</div>
					</div>
				</CardContent>
			</Card>
			
			{/* Per-Pair Adaptive Params */}
			<div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-2">
				{PAIRS.map((coin, idx) => {
					const params = adaptiveParamsQueries[idx];
					const paramLoading = params === undefined && !loading;
					
					return (
						<Card key={coin} className="border-l-2 border-l-primary">
							<CardHeader className="pb-1 pt-2 px-3">
								<div className="flex items-center justify-between">
									<span className="font-mono font-bold">{coin}</span>
									{params?.regime && (
										<Badge variant="outline" className="text-[10px] px-1 py-0">
											{params.regime}
										</Badge>
									)}
								</div>
							</CardHeader>
							<CardContent className="text-[10px] space-y-0.5 px-3 pb-2">
								{paramLoading ? (
									<div className="text-muted-foreground">Loading...</div>
								) : params ? (
									<>
										{params.params.minRiskReward !== undefined && (
											<div>R:R: {params.params.minRiskReward.toFixed(2)}</div>
										)}
										{params.params.volatilityFloor !== undefined && (
											<div>Vol Floor: {params.params.volatilityFloor.toFixed(4)}</div>
										)}
										{params.params.supportPercentile !== undefined && (
											<div>Support: {(params.params.supportPercentile * 100).toFixed(0)}%</div>
										)}
										{params.params.resistancePercentile !== undefined && (
											<div>Resistance: {(params.params.resistancePercentile * 100).toFixed(0)}%</div>
										)}
										<div className="text-muted-foreground mt-1">
											{params.performance.trades} trades, {(params.performance.winRate * 100).toFixed(0)}% win
										</div>
									</>
								) : (
									<div className="text-muted-foreground">Using base config</div>
								)}
							</CardContent>
						</Card>
					);
				})}
			</div>
		</Container>
	);
}

