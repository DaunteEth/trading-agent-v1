# Trading Bot Analysis: Decision Blocking & Trade Patterns

## Observations from Production Data

### Trade Pattern Analysis (from screenshot)
- **Total trades shown**: 6 trades
- **Trade distribution**: 5 BTC SELL, 1 SOL SELL
- **BUY trades**: 0 (none shown)
- **Trade frequency**: Very low (appears to be hours/days between trades)
- **Filters field**: Empty/null for all trades shown
- **Timestamps**: August 12, 2025

### Critical Findings

#### 1. **Complete Absence of BUY Trades**
All trades shown are SELLs, indicating:
- BUY signals are being blocked by filters
- Risk/reward thresholds may be too strict
- Open risk limits may be preventing new positions
- Volatility/momentum gates may be blocking entries

#### 2. **Empty Filters Field**
The `filters` column is empty/null, which suggests:
- The snapshot may not be serializing properly
- OR this data is from before fixes were deployed
- OR the snapshot object is empty/null

**Code location**: `bot-core/trading-agent.ts:381` passes `filters: snapshot` to executor
**Storage**: `bot-core/execution/executor.ts:282` does `JSON.stringify(request.filters)`

#### 3. **Low Trade Frequency**
Very few trades suggest:
- Most cadence ticks result in HOLD decisions
- Multiple gates are blocking simultaneously
- Market conditions may not meet strategy criteria

## Root Cause Analysis

### Potential Blocking Mechanisms

#### A. Risk/Reward Threshold (FIXED ✅)
- **Issue**: Threshold mismatch (config=2, code=3)
- **Fix**: Unified to single source (`config.strategy.minRiskReward`)
- **Impact**: Should allow more BUY trades if threshold was the blocker

#### B. Open Risk Limits
- **Config**: `RISK_MAX_OPEN_RISK_FRACTION` defaults to 0.35 (35%)
- **Behavior**: Blocks new BUYs when `openRisk / equity >= 0.35`
- **Diagnosis**: If portfolio already has significant open positions, new BUYs will be blocked

#### C. Volatility Floor
- **Config**: `STRATEGY_VOLATILITY_FLOOR` defaults to 0.0003 (0.03%)
- **Behavior**: Blocks BUY/SELL when realized volatility < floor
- **Diagnosis**: Low volatility periods will prevent trading

#### D. Momentum Gates
- **Short window**: 20 seconds
- **Long window**: 90 seconds
- **Behavior**: Requires sufficient momentum in both windows
- **Diagnosis**: Slow markets may fail momentum checks

#### E. History Sample Requirements
- **Config**: `STRATEGY_MIN_SAMPLES` defaults to 120
- **Behavior**: Blocks signals when price history < 120 samples
- **Diagnosis**: Early market data or gaps may cause blocking

#### F. Cooldown Periods
- **Duration**: 2 seconds after each trade
- **Behavior**: Prevents immediate re-entry
- **Diagnosis**: Should not explain long gaps between trades

### Timestamp Issues (FIXED ✅)
- **Issue**: Potential timestamp format inconsistencies (seconds vs milliseconds)
- **Fix**: Added normalization and validation
- **Impact**: Should prevent window calculation errors

## Diagnostic Recommendations

### Immediate Actions

1. **Query Cadence Summaries** to understand hold vs decision ratio
2. **Review Agent Runs** to see which gates are blocking
3. **Check Bot State** to understand current portfolio
4. **Examine Recent Agent Runs** for HOLD rationales

### Data to Collect

1. **Cadence Summary Statistics**: Total decisions vs holds by coin
2. **Gate Blocking Distribution**: Count of each gate type
3. **Portfolio State**: Current positions, open risk / equity ratio
4. **Market Data Quality**: Quote staleness, timestamp ordering

## Code Fixes Applied

### ✅ Completed Fixes

1. **Risk/Reward Threshold Unification** - Removed hardcoded fallbacks
2. **Timestamp Normalization** - Added utilities and validation
3. **Agent Instructions Update** - Now references config dynamically
4. **Redundant Validation Removal** - Simplified validation flow
5. **Market Data Staleness Detection** - Added staleness checks
6. **Diagnostic Script Enhancement** - Comprehensive analysis tools

## Next Steps

1. Run diagnostic script (requires `.env.local`)
2. Query recent agent runs to see HOLD reasons
3. Check bot state for open risk / equity ratio
4. Review cadence dashboard for decision vs hold rates

