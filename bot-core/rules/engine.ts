/**
 * Trading Rules Engine
 * 
 * Evaluates trading rules before each decision to enable per-pair customization
 * and advanced risk management. Supports both global rules and per-pair rules.
 */

import { marketState } from "../market-data/state";
import type { IndicatorSet } from "../indicators";
import { getPortfolioState } from "../execution/executor";

/**
 * Trading rule definition
 */
export interface TradingRule {
	ruleId: string; // Changed from 'id' to match schema
	type: 'global' | 'per-pair';
	coins: string[]; // ['ALL'] for global, ['BTC', 'ETH'] for specific pairs
	condition: RuleCondition;
	action: RuleAction;
	active: boolean;
	priority: number;
	createdAt: number;
	updatedAt: number;
	createdBy: 'user' | 'agent' | 'system';
	description?: string;
	firedCount?: number;
	lastFiredAt?: number;
}

/**
 * Rule condition - defines when a rule should trigger
 */
export interface RuleCondition {
	// Simple indicator-based conditions
	indicator?: 'rsi7' | 'rsi14' | 'macd' | 'ema20' | 'ema50' | 'atr14' | 'volume';
	operator?: 'gt' | 'lt' | 'eq' | 'between';
	value?: number | [number, number];
	timeframe?: '1min' | '3min' | '1hour' | '4hour';
	
	// Composite conditions
	and?: RuleCondition[];
	or?: RuleCondition[];
	
	// Custom function (for advanced use cases)
	evaluate?: (context: MarketContext) => boolean;
}

/**
 * Rule action - defines what happens when rule triggers
 */
export interface RuleAction {
	type: 'block_trade' | 'force_exit' | 'adjust_size' | 'set_param' | 'alert';
	params?: Record<string, unknown>;
	message?: string;
}

/**
 * Market context for rule evaluation
 */
export interface MarketContext {
	coin: string;
	currentPrice: number;
	indicators: {
		'1min'?: IndicatorSet | null;
		'3min'?: IndicatorSet | null;
		'1hour'?: IndicatorSet | null;
		'4hour'?: IndicatorSet | null;
	};
	portfolio: {
		balance: number;
		equity: number;
		openRisk: number;
		positionSize: number;
	};
	timestamp: number;
}

/**
 * Rule evaluation result
 */
export interface RuleEvaluationResult {
	triggered: boolean;
	rule?: TradingRule;
	action?: RuleAction;
	message?: string;
}

/**
 * Rules Engine
 */
export class RulesEngine {
	private rules: TradingRule[] = [];
	private rulesFiredLog: Map<string, number[]> = new Map(); // Track when rules fired

	/**
	 * Load rules from storage
	 */
	loadRules(rules: TradingRule[]) {
		// Sort by priority (higher first)
		this.rules = rules
			.filter(r => r.active)
			.sort((a, b) => b.priority - a.priority);
	}

	/**
	 * Add a rule
	 */
	addRule(rule: TradingRule) {
		this.rules.push(rule);
		// Re-sort by priority
		this.rules.sort((a, b) => b.priority - a.priority);
	}

	/**
	 * Remove a rule
	 */
	removeRule(ruleId: string) {
		this.rules = this.rules.filter(r => r.ruleId !== ruleId);
	}

	/**
	 * Update a rule
	 */
	updateRule(ruleId: string, updates: Partial<TradingRule>) {
		const index = this.rules.findIndex(r => r.ruleId === ruleId);
		if (index >= 0) {
			this.rules[index] = {
				...this.rules[index],
				...updates,
				updatedAt: Date.now(),
			};
			// Re-sort if priority changed
			if (updates.priority !== undefined) {
				this.rules.sort((a, b) => b.priority - a.priority);
			}
		}
	}

	/**
	 * Evaluate rules for a trading decision
	 */
	async evaluateRules(
		coin: string,
		decisionType: 'buy' | 'sell'
	): Promise<RuleEvaluationResult[]> {
		try {
		const context = await this.buildMarketContext(coin);
		const results: RuleEvaluationResult[] = [];

		for (const rule of this.rules) {
				try {
			// Check if rule applies to this coin
			if (!this.ruleApplies(rule, coin)) {
				continue;
			}

			// Evaluate condition
			const triggered = await this.evaluateCondition(rule.condition, context);

			if (triggered) {
				// Log that rule fired
				this.logRuleFired(rule.ruleId);

				results.push({
					triggered: true,
					rule,
					action: rule.action,
					message: rule.description ?? `Rule ${rule.ruleId} triggered`,
				});

				// If action is block_trade, we can stop evaluating
				if (rule.action.type === 'block_trade') {
					break; // Higher priority block takes precedence
				}
					}
				} catch (ruleError) {
					console.error(
						`[RulesEngine] Error evaluating rule ${rule.ruleId}: ${ruleError instanceof Error ? ruleError.message : String(ruleError)}`
					);
					// Continue with next rule rather than failing entire evaluation
			}
		}

		return results;
		} catch (error) {
			console.error(
				`[RulesEngine] Error building market context for ${coin}: ${error instanceof Error ? error.message : String(error)}`
			);
			// Return empty results if we can't build context - don't block trading
			return [];
		}
	}

	/**
	 * Check if a rule should block a trade
	 */
	async shouldBlockTrade(coin: string, decisionType: 'buy' | 'sell'): Promise<{
		blocked: boolean;
		reason?: string;
		rule?: TradingRule;
	}> {
		try {
		const results = await this.evaluateRules(coin, decisionType);
		
		const blockingRule = results.find(r => r.action?.type === 'block_trade');
		
		if (blockingRule) {
			return {
				blocked: true,
				reason: blockingRule.message ?? 'Trade blocked by rule',
				rule: blockingRule.rule,
			};
		}

		return { blocked: false };
		} catch (error) {
			// If rules fail to evaluate, don't block the trade - log and continue
			console.error(
				`[RulesEngine] Error in shouldBlockTrade for ${coin}: ${error instanceof Error ? error.message : String(error)}`
			);
			return { blocked: false };
		}
	}

	/**
	 * Get rules that apply to a specific coin
	 */
	getRulesForCoin(coin: string): TradingRule[] {
		return this.rules.filter(r => this.ruleApplies(r, coin));
	}

	/**
	 * Get all active rules
	 */
	getAllRules(): TradingRule[] {
		return [...this.rules];
	}

	/**
	 * Check if rule applies to given coin
	 */
	private ruleApplies(rule: TradingRule, coin: string): boolean {
		if (rule.type === 'global' || rule.coins.includes('ALL')) {
			return true;
		}
		return rule.coins.includes(coin);
	}

	/**
	 * Build market context for rule evaluation
	 */
	private async buildMarketContext(coin: string): Promise<MarketContext> {
		const multiframe = marketState.getMultiTimeframeContext(coin);
		const portfolio = getPortfolioState();
		const position = portfolio.positions[coin];

		return {
			coin,
			currentPrice: multiframe.current.price,
			indicators: {
				'1min': multiframe['1min']?.indicators ?? null,
				'3min': multiframe['3min']?.indicators ?? null,
				'1hour': multiframe['1hour']?.indicators ?? null,
				'4hour': multiframe['4hour']?.indicators ?? null,
			},
			portfolio: {
				balance: portfolio.balance,
				equity: portfolio.equity,
				openRisk: portfolio.openRisk,
				positionSize: position?.size ?? 0,
			},
			timestamp: Date.now(),
		};
	}

	/**
	 * Evaluate a condition
	 */
	private async evaluateCondition(
		condition: RuleCondition,
		context: MarketContext
	): Promise<boolean> {
		// Handle composite conditions
		if (condition.and) {
			return Promise.all(
				condition.and.map(c => this.evaluateCondition(c, context))
			).then(results => results.every(r => r));
		}

		if (condition.or) {
			return Promise.all(
				condition.or.map(c => this.evaluateCondition(c, context))
			).then(results => results.some(r => r));
		}

		// Handle custom function
		if (condition.evaluate) {
			return condition.evaluate(context);
		}

		// Handle indicator-based conditions
		if (condition.indicator && condition.operator && condition.value !== undefined) {
			const timeframe = condition.timeframe ?? '3min';
			const indicators = context.indicators[timeframe];

			if (!indicators) {
				return false;
			}

			const indicatorValue = this.getIndicatorValue(indicators, condition.indicator);

			if (indicatorValue === null || indicatorValue === undefined) {
				return false;
			}

			return this.compareValues(indicatorValue, condition.operator, condition.value);
		}

		// No valid condition specified
		return false;
	}

	/**
	 * Get indicator value from indicator set
	 */
	private getIndicatorValue(
		indicators: IndicatorSet,
		indicator: string
	): number | null {
		switch (indicator) {
			case 'rsi7':
				return indicators.rsi7?.value ?? null;
			case 'rsi14':
				return indicators.rsi14?.value ?? null;
			case 'macd':
				return indicators.macd?.macd ?? null;
			case 'ema20':
				return indicators.ema20;
			case 'ema50':
				return indicators.ema50;
			case 'atr14':
				return indicators.atr14;
			case 'volume':
				return indicators.volume?.ratio ?? null;
			default:
				return null;
		}
	}

	/**
	 * Compare values based on operator
	 */
	private compareValues(
		value: number,
		operator: string,
		target: number | [number, number]
	): boolean {
		switch (operator) {
			case 'gt':
				return typeof target === 'number' && value > target;
			case 'lt':
				return typeof target === 'number' && value < target;
			case 'eq':
				return typeof target === 'number' && Math.abs(value - target) < 0.0001;
			case 'between':
				return Array.isArray(target) && value >= target[0] && value <= target[1];
			default:
				return false;
		}
	}

	/**
	 * Log that a rule fired
	 */
	private logRuleFired(ruleId: string) {
		const log = this.rulesFiredLog.get(ruleId) ?? [];
		log.push(Date.now());
		// Keep only last 100 fires
		if (log.length > 100) {
			log.shift();
		}
		this.rulesFiredLog.set(ruleId, log);
	}

	/**
	 * Get statistics for a rule
	 */
	getRuleStats(ruleId: string): {
		fireCount: number;
		lastFiredAt: number | null;
		avgFireRate: number; // fires per hour
	} {
		const log = this.rulesFiredLog.get(ruleId) ?? [];
		const lastFiredAt = log.length > 0 ? log[log.length - 1] : null;
		
		// Calculate average fire rate over last 24 hours
		const now = Date.now();
		const oneDayAgo = now - 24 * 60 * 60 * 1000;
		const recentFires = log.filter(ts => ts >= oneDayAgo);
		const avgFireRate = recentFires.length; // Fires per 24 hours

		return {
			fireCount: log.length,
			lastFiredAt,
			avgFireRate,
		};
	}
}

/**
 * Singleton instance for global use
 */
export const rulesEngine = new RulesEngine();

/**
 * Helper function to create a simple rule
 */
export function createSimpleRule(
	ruleId: string,
	description: string,
	coins: string[],
	indicator: RuleCondition['indicator'],
	operator: RuleCondition['operator'],
	value: number | [number, number],
	action: RuleAction,
	priority = 100
): TradingRule {
	return {
		ruleId,
		type: coins.includes('ALL') ? 'global' : 'per-pair',
		coins,
		condition: {
			indicator,
			operator,
			value,
			timeframe: '3min',
		},
		action,
		active: true,
		priority,
		createdAt: Date.now(),
		updatedAt: Date.now(),
		createdBy: 'user',
		description,
	};
}

/**
 * Example: Block BTC trades when RSI > 80 (extremely overbought)
 */
export const EXAMPLE_RULES = {
	blockOverbought: createSimpleRule(
		'block_btc_overbought',
		'Block BTC BUY when RSI(14) > 80 on 4H timeframe',
		['BTC'],
		'rsi14',
		'gt',
		80,
		{ type: 'block_trade', message: 'Market extremely overbought - waiting for pullback' },
		200
	),
	
	blockOversold: createSimpleRule(
		'block_btc_oversold',
		'Block BTC SELL when RSI(14) < 20 on 4H timeframe',
		['BTC'],
		'rsi14',
		'lt',
		20,
		{ type: 'block_trade', message: 'Market extremely oversold - holding position' },
		200
	),
	
	highVolatilityAlert: createSimpleRule(
		'high_volatility_all',
		'Alert when ATR(14) exceeds 2x normal on any pair',
		['ALL'],
		'atr14',
		'gt',
		0.05, // This should be dynamically calculated
		{ type: 'alert', message: 'High volatility detected - adjust stops' },
		50
	),
};

