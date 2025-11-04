import { useQuery, useMutation } from 'convex/react';
import { api } from '@/lib/convex';
import { Container } from '@/components/layout/Container';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { BacktestResults } from '@/components/dashboard/BacktestResults';
import { useState } from 'react';

const PAIRS = ["BTC", "ETH", "SOL", "BNB", "SUI", "LINK", "ZEC", "HYPE"] as const;

export function StrategyPage() {
	const config = useQuery(api.dashboard.getBotConfig.getBotConfig, {});
	const updateFeatures = useMutation(api.botConfig.updateFeatures.updateFeatures);
	
	// Get adaptive params for all pairs
	const adaptiveParamsQueries = PAIRS.map(coin => 
		useQuery(api.strategyParams.getLatestParams.getLatestParams, { coin })
	);
	
	const loading = config === undefined;
	const [updating, setUpdating] = useState(false);
	
	const handleToggleCooldown = async (enabled: boolean) => {
		setUpdating(true);
		try {
			await updateFeatures({ cooldownEnabled: enabled });
		} catch (error) {
			console.error('Failed to update cooldown:', error);
		} finally {
			setUpdating(false);
		}
	};
	
	const handleToggleStaleData = async (enabled: boolean) => {
		setUpdating(true);
		try {
			await updateFeatures({ staleDataEnabled: enabled });
		} catch (error) {
			console.error('Failed to update stale data:', error);
		} finally {
			setUpdating(false);
		}
	};

		return (
		<Container className="py-4 space-y-3">
			<h1 className="text-2xl font-bold mb-4">Strategy Parameters</h1>
			
			{/* Feature Toggles */}
			<Card>
				<CardHeader className="pb-2">
					<CardTitle className="text-base">Feature Toggles</CardTitle>
					<p className="text-xs text-muted-foreground mt-1">
						Control cooldown and stale data checks
					</p>
				</CardHeader>
				<CardContent className="text-sm space-y-3">
					<div className="flex items-center justify-between p-3 bg-muted/50 rounded">
						<div>
							<div className="font-medium">Cooldown Protection</div>
							<div className="text-xs text-muted-foreground">
								Prevents rapid flip-flopping between BUY/SELL (45s high / 240s medium cadence)
							</div>
						</div>
						<label className="relative inline-flex items-center cursor-pointer">
							<input
								type="checkbox"
								checked={config?.features?.cooldownEnabled ?? false}
								onChange={(e) => handleToggleCooldown(e.target.checked)}
								disabled={updating || loading}
								className="sr-only peer"
							/>
							<div className="w-11 h-6 bg-muted peer-focus:outline-none peer-focus:ring-2 peer-focus:ring-primary rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-success"></div>
						</label>
					</div>
					<div className="flex items-center justify-between p-3 bg-muted/50 rounded">
						<div>
							<div className="font-medium">Stale Data Check</div>
							<div className="text-xs text-muted-foreground">
								Blocks trades when market quotes are older than threshold (15s default)
							</div>
						</div>
						<label className="relative inline-flex items-center cursor-pointer">
							<input
								type="checkbox"
								checked={config?.features?.staleDataEnabled ?? true}
								onChange={(e) => handleToggleStaleData(e.target.checked)}
								disabled={updating || loading}
								className="sr-only peer"
							/>
							<div className="w-11 h-6 bg-muted peer-focus:outline-none peer-focus:ring-2 peer-focus:ring-primary rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-success"></div>
						</label>
					</div>
				</CardContent>
			</Card>
			
			{/* Base Config */}
			<Card>
				<CardHeader className="pb-2">
					<CardTitle className="text-base">Base Configuration</CardTitle>
					<p className="text-xs text-muted-foreground mt-1">
						Default values from .env.local - <strong>Per-coin adaptive params below override these when set</strong>
					</p>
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
					
					const hasAdaptiveParams = params && (
						params.params.minRiskReward !== undefined ||
						params.params.volatilityFloor !== undefined ||
						params.params.supportPercentile !== undefined ||
						params.params.resistancePercentile !== undefined
					);
					
					return (
						<Card key={coin} className={`border-l-2 ${hasAdaptiveParams ? 'border-l-success' : 'border-l-muted'}`}>
							<CardHeader className="pb-1 pt-2 px-3">
								<div className="flex items-center justify-between">
									<span className="font-mono font-bold">{coin}</span>
									{hasAdaptiveParams ? (
										<Badge variant="success" className="text-[10px] px-1 py-0">
											ACTIVE
										</Badge>
									) : (
										<Badge variant="outline" className="text-[10px] px-1 py-0">
											BASE
										</Badge>
									)}
								</div>
							</CardHeader>
							<CardContent className="text-[10px] space-y-0.5 px-3 pb-2">
								{paramLoading ? (
									<div className="text-muted-foreground">Loading...</div>
								) : params && hasAdaptiveParams ? (
									<>
										{params.params.volatilityFloor !== undefined && (
											<div className="font-medium text-success">Vol Floor: {params.params.volatilityFloor.toFixed(5)} ✓</div>
										)}
										{params.params.minRiskReward !== undefined && (
											<div>R:R: {params.params.minRiskReward.toFixed(2)}</div>
										)}
										{params.params.supportPercentile !== undefined && (
											<div>Support: {(params.params.supportPercentile * 100).toFixed(0)}%</div>
										)}
										{params.params.resistancePercentile !== undefined && (
											<div>Resistance: {(params.params.resistancePercentile * 100).toFixed(0)}%</div>
										)}
										<div className="text-muted-foreground mt-1 pt-1 border-t border-border/50">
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
			
			{/* Backtest Results */}
			<BacktestResults />
		</Container>
	);
}

