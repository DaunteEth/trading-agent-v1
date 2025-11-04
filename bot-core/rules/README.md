# Trading Rules Engine

## Overview

The Trading Rules Engine provides a flexible system for defining custom trading constraints and risk management rules. Rules can be global (apply to all coins) or per-pair (apply to specific coins). Rules are evaluated before each trade execution and can block trades, force exits, adjust position sizes, or trigger alerts.

## Architecture

### Components

1. **RulesEngine** (`bot-core/rules/engine.ts`)
   - Singleton instance: `rulesEngine`
   - Evaluates rules against market context
   - Returns blocking decisions before trade execution

2. **Convex Storage** (`convex/rules/`)
   - `tradingRules` table stores rule definitions
   - Rules stored as JSON-serialized condition/action pairs
   - Supports CRUD operations via mutations/queries

3. **Integration Points**
   - `bot-core/trading-agent.ts`: `execute_trade` tool checks rules (line 423)
   - `bot-core/agents/orchestrator.ts`: `ExecutionAgent` checks rules (line 354)
   - `bot-core/main.ts`: Rules loaded from Convex on startup (line 126-164)

## Rule Definition

### Rule Structure

```typescript
interface TradingRule {
  ruleId: string;           // Unique identifier
  type: 'global' | 'per-pair';
  coins: string[];          // ['ALL'] for global, ['BTC', 'ETH'] for specific
  condition: RuleCondition;  // When rule triggers
  action: RuleAction;        // What happens when triggered
  active: boolean;          // Enable/disable toggle
  priority: number;         // Higher priority = evaluated first
  createdAt: number;
  updatedAt: number;
  createdBy: 'user' | 'agent' | 'system';
  description?: string;
  firedCount?: number;      // Statistics
  lastFiredAt?: number;
}
```

### Condition Types

**Indicator-based:**
```typescript
{
  indicator: 'rsi7' | 'rsi14' | 'macd' | 'ema20' | 'ema50' | 'atr14' | 'volume',
  operator: 'gt' | 'lt' | 'eq' | 'between',
  value: number | [number, number],
  timeframe?: '1min' | '3min' | '1hour' | '4hour'
}
```

**Composite:**
```typescript
{
  and: [RuleCondition, RuleCondition],  // All must be true
  or: [RuleCondition, RuleCondition]     // Any must be true
}
```

**Custom:**
```typescript
{
  evaluate: (context: MarketContext) => boolean
}
```

### Action Types

- `block_trade`: Prevent trade execution
- `force_exit`: Close position immediately
- `adjust_size`: Modify position size
- `set_param`: Override strategy parameter
- `alert`: Log warning without blocking

## Integration Flow

1. **Startup** (`bot-core/main.ts`):
   - Rules loaded from Convex `tradingRules` table
   - Deserialized from JSON strings (condition/action)
   - Loaded into `rulesEngine` singleton
   - Logged: `"Loaded X active trading rules from Convex"`

2. **Trade Execution** (`bot-core/trading-agent.ts`, `bot-core/agents/orchestrator.ts`):
   - Before executing trade, call `rulesEngine.shouldBlockTrade(coin, side)`
   - If blocked, return error with rule ID and reason
   - Trade is rejected without calling executor

3. **Rule Evaluation**:
   - Rules evaluated in priority order (highest first)
   - First matching rule's action is applied
   - Market context built from current indicators, portfolio state

## Usage Examples

### Create Rule via UI

Navigate to Rules page (`/rules`) and use the rule creation form.

### Create Rule via Chat Agent

Use the strategy chat assistant:
```
"Create a rule to block BTC trades when RSI14 > 70"
```

### Create Rule Programmatically

```typescript
import { rulesEngine, createSimpleRule } from './rules/engine';

const rule = createSimpleRule(
  'rsi-overbought-btc',
  'Block BTC buys when RSI14 > 70',
  ['BTC'],
  'rsi14',
  'gt',
  70,
  { type: 'block_trade', message: 'RSI overbought' },
  100  // priority
);

rulesEngine.addRule(rule);
```

## Rule Statistics

Rules track firing statistics:
- `firedCount`: Number of times rule has triggered
- `lastFiredAt`: Timestamp of last trigger
- Accessible via `rulesEngine.getRuleStats(ruleId)`

## Best Practices

1. **Priority**: Set higher priority for critical risk rules (e.g., max position size)
2. **Specificity**: Use per-pair rules for coin-specific constraints
3. **Testing**: Test rules in paper trading before enabling live
4. **Monitoring**: Review `firedCount` regularly to ensure rules are working as expected
5. **Descriptions**: Always include clear descriptions for maintainability

## Limitations

- Rules cannot modify trade size after executor validation (executor has final say)
- Rules cannot override hard safety limits (40% open risk cap)
- Custom `evaluate` functions run synchronously (keep lightweight)

## Troubleshooting

**Rules not loading:**
- Check Convex logs for deserialization errors
- Verify rule `condition` and `action` are valid JSON

**Rules not firing:**
- Check rule `active` status
- Verify rule `coins` array includes target coin or 'ALL'
- Check rule condition matches current market state

**Performance:**
- Rules evaluated on every trade attempt (no caching)
- Complex composite conditions may add latency
- Keep custom `evaluate` functions fast (<10ms)

