import { useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { usePaginatedQuery, useQuery } from 'convex/react';
import { api } from '@/lib/convex';
import { LoadingSpinner } from '@/components/common/LoadingSpinner';

export function TradeDiagnostics() {
	const [selectedCoin, setSelectedCoin] = useState<string>('all');
	const config = useQuery(api.dashboard.getBotConfig.getBotConfig, {});
	
	// OPTIMIZED: Limit to 25 runs to reduce polling overhead
	// Note: Using 'as any' because getAgentRuns uses manual pagination that returns null for continueCursor
	const { results: runs } = usePaginatedQuery(
		api.agents.getAgentRuns.getAgentRuns as any,
		{},
		{ initialNumItems: 25 }
	);
	
	const loading = runs === undefined || config === undefined;
	const cooldownEnabled = config?.features?.cooldownEnabled ?? true;
	const staleDataEnabled = config?.features?.staleDataEnabled ?? true;
	const safeRuns = runs ?? [];

	// Parse rationale to extract blocking reasons
	function parseBlockingReasons(rationale: string): string[] {
		const reasons: string[] = [];
		
		// Look for common gate patterns
		if (rationale.includes('riskRewardGate') || rationale.includes('Risk/reward')) {
			reasons.push('Risk/Reward Ratio');
		}
		if (rationale.includes('openRiskGate') || rationale.includes('Open risk')) {
			reasons.push('Open Risk Limit');
		}
		if (rationale.includes('volatilityGate') || rationale.includes('Volatility')) {
			reasons.push('Volatility Floor');
		}
		if (rationale.includes('historyGate') || rationale.includes('Insufficient price history')) {
			reasons.push('Insufficient History');
		}
		if (rationale.includes('momentumGate') || rationale.includes('Momentum thresholds') || rationale.includes('momentumGate=ON')) {
			reasons.push('Momentum Thresholds');
		}
		// Only show cooldown if feature is enabled
		if (cooldownEnabled && (rationale.includes('cooldown') || rationale.includes('Cooldown') || rationale.includes('cooldown=ON'))) {
			reasons.push('Cooldown Active');
		}
		// Only show stale data if feature is enabled
		if (staleDataEnabled && (rationale.includes('stale') || rationale.includes('Stale data') || rationale.includes('stale data'))) {
			reasons.push('Stale Market Data');
		}
		
		if (reasons.length === 0 && rationale.includes('HOLD')) {
			reasons.push('No Clear Signal');
		}

		return reasons;
	}

	// Get unique coins - filter out undefined/null coins
	const coins = Array.from(new Set(safeRuns.map(r => r.coin).filter(Boolean))).sort();
	const filteredRuns = selectedCoin === 'all' 
		? safeRuns 
		: safeRuns.filter(r => r.coin === selectedCoin);

	// Group by blocking reason
	const blockingStats: Record<string, number> = {};
	safeRuns.forEach(run => {
		if (!run || !run.rationale) return;
		const reasons = parseBlockingReasons(run.rationale);
		if (reasons.length === 0) {
			blockingStats['Unknown'] = (blockingStats['Unknown'] || 0) + 1;
		} else {
			reasons.forEach(reason => {
				blockingStats[reason] = (blockingStats[reason] || 0) + 1;
			});
		}
	});

	if (loading) {
		return (
			<Card>
				<CardHeader>
					<CardTitle>Trade Diagnostics</CardTitle>
				</CardHeader>
				<CardContent>
					<LoadingSpinner />
				</CardContent>
			</Card>
		);
	}

	// Show empty state if no runs (bot stopped or no decisions yet)
	if (safeRuns.length === 0) {
		return (
			<Card>
				<CardHeader>
					<CardTitle>Trade Diagnostics</CardTitle>
				</CardHeader>
				<CardContent>
					<div className="text-center text-muted-foreground py-8">
						<p className="text-sm">No agent runs found.</p>
						<p className="text-xs mt-2">Start the bot to see trade diagnostics.</p>
					</div>
				</CardContent>
			</Card>
		);
	}

	return (
		<Card>
			<CardHeader>
				<div className="flex items-center justify-between">
					<CardTitle>Why Trades Are Being Blocked</CardTitle>
					<select
						value={selectedCoin}
						onChange={(e) => setSelectedCoin(e.target.value)}
						className="text-xs px-2 py-1 rounded border border-border bg-background"
					>
						<option value="all">All Coins</option>
						{coins.map(coin => (
							<option key={coin} value={coin}>{coin}</option>
						))}
					</select>
				</div>
			</CardHeader>
			<CardContent className="space-y-4">
				{/* Feature Status */}
				<div className="flex gap-2 text-xs text-muted-foreground mb-2">
					{!cooldownEnabled && <Badge variant="outline" className="text-xs">Cooldown Disabled</Badge>}
					{!staleDataEnabled && <Badge variant="outline" className="text-xs">Stale Check Disabled</Badge>}
				</div>
				
				{/* Blocking Stats */}
				<div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2">
					{Object.entries(blockingStats)
						.sort(([, a], [, b]) => b - a)
						.map(([reason, count]) => (
							<div key={reason} className="text-center p-2 bg-muted/50 rounded">
								<div className="text-lg font-bold">{count}</div>
								<div className="text-xs text-muted-foreground">{reason}</div>
							</div>
						))}
				</div>

				{/* Recent Decisions */}
				<div className="border-t border-border pt-4">
					<h3 className="text-sm font-semibold mb-2">Recent Decisions ({filteredRuns.length})</h3>
					<div className="space-y-2 max-h-[300px] overflow-y-auto">
						{filteredRuns.slice(0, 10).map((run) => {
							if (!run || !run.rationale) return null;
							const reasons = parseBlockingReasons(run.rationale);
							const isHold = run.rationale.includes('HOLD') || run.rationale.includes('Hold');
							
							return (
								<div
									key={run._id}
									className="p-3 bg-muted/30 rounded border border-border text-xs"
								>
									<div className="flex items-center justify-between mb-1">
										<div className="flex items-center gap-2">
											<Badge variant={isHold ? 'outline' : 'success'} className="text-xs">
												{isHold ? 'HOLD' : 'ACTIVE'}
											</Badge>
											<span className="font-medium">{run.coin || 'UNKNOWN'}</span>
											<span className="text-muted-foreground">
												{run.timestamp ? new Date(run.timestamp).toLocaleTimeString() : 'N/A'}
											</span>
										</div>
									</div>
									{reasons.length > 0 && (
										<div className="flex flex-wrap gap-1 mt-2">
											{reasons.map((reason) => (
												<Badge key={reason} variant="outline" className="text-xs">
													{reason}
												</Badge>
											))}
										</div>
									)}
									<p className="text-muted-foreground mt-2 line-clamp-2 text-xs">
										{run.rationale.substring(0, 150)}{run.rationale.length > 150 ? '...' : ''}
									</p>
								</div>
							);
						})}
						{filteredRuns.length === 0 && (
							<div className="text-center text-muted-foreground py-4">
								No recent decisions found
							</div>
						)}
					</div>
				</div>
			</CardContent>
		</Card>
	);
}

