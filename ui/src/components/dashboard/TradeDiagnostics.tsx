import { useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { useQuery } from 'convex/react';
import { api } from '@/lib/convex';
import { LoadingSpinner } from '@/components/common/LoadingSpinner';

interface AgentRun {
	_id: string;
	coin: string;
	timestamp: number;
	rationale: string;
	snapshot: string;
	toolCalls: Array<{
		name: string;
		latencyMs?: number;
		payload?: string;
	}>;
}

export function TradeDiagnostics() {
	const [selectedCoin, setSelectedCoin] = useState<string>('all');
	
	const runsData = useQuery(api.agents.getAgentRuns.getAgentRuns, {
		limit: 20,
	});
	
	const runs = runsData ?? [];
	const loading = runsData === undefined;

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
		if (rationale.includes('momentumGate') || rationale.includes('Momentum thresholds')) {
			reasons.push('Momentum Thresholds');
		}
		if (rationale.includes('cooldown') || rationale.includes('Cooldown')) {
			reasons.push('Cooldown Active');
		}
		if (rationale.includes('stale') || rationale.includes('Stale data')) {
			reasons.push('Stale Market Data');
		}
		
		if (reasons.length === 0 && rationale.includes('HOLD')) {
			reasons.push('No Clear Signal');
		}

		return reasons;
	}

	// Get unique coins
	const coins = Array.from(new Set(runs.map(r => r.coin))).sort();
	const filteredRuns = selectedCoin === 'all' 
		? runs 
		: runs.filter(r => r.coin === selectedCoin);

	// Group by blocking reason
	const blockingStats: Record<string, number> = {};
	runs.forEach(run => {
		const reasons = parseBlockingReasons(run.rationale);
		if (reasons.length === 0) {
			blockingStats['Unknown'] = (blockingStats['Unknown'] || 0) + 1;
		} else {
			reasons.forEach(reason => {
				blockingStats[reason] = (blockingStats[reason] || 0) + 1;
			});
		}
	});

	if (loading && runs.length === 0) {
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
											<span className="font-medium">{run.coin}</span>
											<span className="text-muted-foreground">
												{new Date(run.timestamp).toLocaleTimeString()}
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
										{run.rationale.substring(0, 150)}...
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

