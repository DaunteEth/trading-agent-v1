import { useQuery } from 'convex/react';
import { api } from '@/lib/convex';
import { Container } from '@/components/layout/Container';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';

export function RulesPage() {
	const rules = useQuery(api.rules.getRules.getAllRules, { activeOnly: false });
	
	const loading = rules === undefined;
	const activeRules = rules?.filter((r: any) => r.active) ?? [];
	const inactiveRules = rules?.filter((r: any) => !r.active) ?? [];

	return (
		<Container className="py-4 space-y-3">
			<div className="flex items-center justify-between mb-4">
				<h1 className="text-2xl font-bold">Trading Rules</h1>
				<div className="text-sm text-muted-foreground">
					{activeRules.length} active • {inactiveRules.length} inactive
				</div>
			</div>

			{/* Info Card */}
			<Card>
				<CardHeader className="pb-2">
					<CardTitle className="text-base">Rule System Overview</CardTitle>
				</CardHeader>
				<CardContent className="text-sm space-y-2">
					<p className="text-muted-foreground">
						Trading rules allow per-pair customization and advanced risk management.
						Rules are evaluated before each trading decision in priority order.
					</p>
					<div className="grid grid-cols-2 gap-2 text-xs">
						<div>
							<strong>Supported Indicators:</strong>
							<div className="text-muted-foreground">RSI(7), RSI(14), MACD, EMA(20), EMA(50), ATR(14), Volume</div>
						</div>
						<div>
							<strong>Actions:</strong>
							<div className="text-muted-foreground">Block Trade, Alert</div>
						</div>
					</div>
					<div className="text-xs text-muted-foreground border-t border-border pt-2">
						<strong>How to Create Rules:</strong> Use the Strategy Chat Assistant (bottom-right corner) to create rules conversationally.
						Example: "Create a rule to block BTC buys when RSI(14) is above 80"
					</div>
				</CardContent>
			</Card>

			{loading ? (
				<Card>
					<CardContent className="py-8 text-center text-muted-foreground">
						Loading rules...
					</CardContent>
				</Card>
			) : rules.length === 0 ? (
				<Card>
					<CardContent className="py-8 text-center">
						<div className="text-muted-foreground mb-2">No trading rules configured</div>
						<div className="text-xs text-muted-foreground">
							Use the Strategy Chat to create your first rule
						</div>
					</CardContent>
				</Card>
			) : (
				<div className="space-y-3">
					{/* Active Rules */}
					{activeRules.length > 0 && (
						<div>
							<h2 className="text-sm font-semibold text-muted-foreground mb-2">Active Rules</h2>
							<div className="space-y-2">
						{activeRules
							.sort((a: any, b: any) => b.priority - a.priority)
							.map((rule: any) => (
								<RuleCard key={rule._id} rule={rule} />
							))}
							</div>
						</div>
					)}

					{/* Inactive Rules */}
					{inactiveRules.length > 0 && (
						<div>
							<h2 className="text-sm font-semibold text-muted-foreground mb-2">Inactive Rules</h2>
							<div className="space-y-2">
						{inactiveRules.map((rule: any) => (
							<RuleCard key={rule._id} rule={rule} />
						))}
							</div>
						</div>
					)}
				</div>
			)}
		</Container>
	);
}

interface RuleCardProps {
	rule: {
		ruleId: string;
		type: 'global' | 'per-pair';
		coins: string[];
		active: boolean;
		priority: number;
		description?: string;
		createdBy: 'user' | 'agent' | 'system';
		firedCount?: number;
		lastFiredAt?: number;
		condition: string;
		action: string;
	};
}

function RuleCard({ rule }: RuleCardProps) {
	// Parse condition and action for display
	let conditionDisplay = 'Unknown condition';
	let actionDisplay = 'Unknown action';

	try {
		const condition = JSON.parse(rule.condition);
		conditionDisplay = `${condition.indicator ?? 'indicator'} ${condition.operator ?? 'op'} ${
			Array.isArray(condition.value) 
				? `[${condition.value.join(', ')}]`
				: condition.value
		}`;
	} catch (e) {
		// Keep default
	}

	try {
		const action = JSON.parse(rule.action);
		actionDisplay = action.type === 'block_trade' 
			? `Block Trade${action.message ? `: ${action.message}` : ''}`
			: action.type === 'alert'
			? `Alert${action.message ? `: ${action.message}` : ''}`
			: action.type;
	} catch (e) {
		// Keep default
	}

	const typeVariant = rule.type === 'global' ? 'outline' : 'default';
	const statusVariant = rule.active ? 'success' : 'outline';
	const sourceVariant = 
		rule.createdBy === 'agent' ? 'default' : 
		rule.createdBy === 'system' ? 'outline' : 
		'default';

	return (
		<Card className={`border-l-2 ${rule.active ? 'border-l-success' : 'border-l-muted'}`}>
			<CardHeader className="pb-2">
				<div className="flex items-center justify-between">
					<div className="flex items-center gap-2">
						<span className="font-mono font-medium text-sm">{rule.ruleId}</span>
						<Badge variant={statusVariant} className="text-[10px] px-1 py-0">
							{rule.active ? 'ACTIVE' : 'INACTIVE'}
						</Badge>
					</div>
					<div className="flex items-center gap-2">
						<Badge variant={typeVariant} className="text-[10px] px-1 py-0">
							{rule.type.toUpperCase()}
						</Badge>
						<Badge variant={sourceVariant} className="text-[10px] px-1 py-0">
							{rule.createdBy.toUpperCase()}
						</Badge>
						<span className="text-[10px] text-muted-foreground">
							P:{rule.priority}
						</span>
					</div>
				</div>
			</CardHeader>
			<CardContent className="text-xs space-y-2">
				{rule.description && (
					<div className="font-medium">{rule.description}</div>
				)}
				
				<div className="space-y-1 text-[10px]">
					<div className="flex gap-2">
						<span className="text-muted-foreground w-20">Applies to:</span>
						<span className="font-mono">
							{rule.coins.includes('ALL') 
								? 'All pairs' 
								: rule.coins.join(', ')}
						</span>
					</div>
					
					<div className="flex gap-2">
						<span className="text-muted-foreground w-20">Condition:</span>
						<span className="font-mono">{conditionDisplay}</span>
					</div>
					
					<div className="flex gap-2">
						<span className="text-muted-foreground w-20">Action:</span>
						<span className="font-mono">{actionDisplay}</span>
					</div>
					
					{rule.firedCount !== undefined && rule.firedCount > 0 && (
						<div className="flex gap-2 pt-1 border-t border-border/50">
							<span className="text-muted-foreground w-20">Stats:</span>
							<span>
								Fired {rule.firedCount} times
								{rule.lastFiredAt && (
									<span className="text-muted-foreground">
										{' '}• Last: {new Date(rule.lastFiredAt).toLocaleString()}
									</span>
								)}
							</span>
						</div>
					)}
				</div>
			</CardContent>
		</Card>
	);
}

