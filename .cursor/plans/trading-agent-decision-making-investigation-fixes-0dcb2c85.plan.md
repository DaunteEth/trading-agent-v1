<!-- 0dcb2c85-4a92-46d6-9477-3e314aaea59d 5a614515-955c-44ba-bb1e-ed364dc70980 -->
# Comprehensive System Review and Enhancements

## Critical Issues Found

### 1. Schema/Field Name Mismatches

- **Problem**: `cadenceSummaries` and `agentRuns` schemas use `ts`, but code inserts with `timestamp`
- **Impact**: Runtime errors, data inconsistency
- **Files**: `convex/schema.ts` (defines `ts`), `live-runner.ts` (uses `timestamp`), `computeMetrics.ts` (uses `timestamp`), `logCadenceSnapshot.ts` (uses `timestamp`), `logCadenceSummary.ts` (accepts `timestamp` param)

### 2. Duplicate Cadence Summary Logging

- **Problem**: `computeMetrics.ts` logs cadence summaries when `cadenceStats`/`backpressure` provided, but `live-runner.ts` already logs every cadence summary
- **Impact**: Duplicate records, wasted storage, inconsistent data
- **Files**: `convex/functions/metrics/computeMetrics.ts` (lines 99-112), `bot-core/live-runner.ts` (lines 412-424)

### 3. Performance Analyzer Redundancy

- **Problem**: `performance-analyzer.ts` recalculates metrics from raw trades instead of querying `analysisReports`
- **Impact**: Duplicate computation, inconsistency with Convex-stored metrics
- **Files**: `bot-core/analysis/performance-analyzer.ts`, `convex/functions/metrics/computeMetrics.ts`

### 4. Memory Issues with `.collect()`

- **Problem**: `runDailyAnalysis.ts` and `listTickers.ts` use `.collect()` which loads all results into memory
- **Impact**: Potential memory exhaustion with large datasets
- **Files**: `convex/functions/cron/runDailyAnalysis.ts` (line 14), `convex/functions/tickers/listTickers.ts` (line 33)

### 5. BotState History Missing

- **Problem**: `botState` uses patch pattern (single document), no historical snapshots
- **Impact**: Cannot audit portfolio state over time, no time-series analysis
- **Files**: `convex/functions/botState/upsert.ts`, `convex/schema.ts`

### 6. Agent Lacks Context Tools

- **Problem**: Trading agent has no tools to query recent performance, trade history, or cadence statistics
- **Impact**: Agent makes decisions without historical context
- **Files**: `bot-core/trading-agent.ts`

### 7. No Adaptive Strategy Parameters

- **Problem**: Strategy parameters are static; no self-improvement based on performance metrics
- **Impact**: System cannot adapt to changing market conditions
- **Files**: `bot-core/strategy/tools.ts`, `bot-core/lib/config.ts`

### 8. Sequential Ticker Processing

- **Problem**: `live-runner.ts` processes tickers sequentially; could use OpenAI parallel tool calls
- **Impact**: Slower decision-making, underutilized agent capabilities
- **Files**: `bot-core/live-runner.ts` (lines 243-272)

### 9. Missing Timestamp Validation

- **Problem**: No stale data detection in market data tools
- **Impact**: Agent may make decisions on outdated market data
- **Files**: `bot-core/market-data/*`, `bot-core/strategy/tools.ts`

### 10. No Specialist Agents

- **Problem**: Single agent handles all aspects (market analysis, risk, execution)
- **Impact**: Less focused decision-making, harder to optimize individual components
- **Files**: `bot-core/trading-agent.ts`, `bot-core/live-runner.ts`

## Implementation Plan

### Phase 1: Critical Fixes (Schema & Data Integrity)

1. **Fix timestamp field mismatches**

- Change `logCadenceSummary` mutation arg from `timestamp` to `ts` to match schema
- Update `live-runner.ts` to use `ts` when calling `logAgentRun` and `logCadenceSummary`
- Fix `computeMetrics.ts` line 101: change `timestamp:` to `ts:`
- Fix `logCadenceSnapshot.ts` line 29: change `timestamp:` to `ts:`
- Ensure all Convex inserts use `ts` consistently

2. **Remove duplicate cadence logging**

- Remove cadence summary insertion from `computeMetrics.ts` (lines 99-112)
- Keep only `live-runner.ts` cadence logging as source of truth

3. **Fix `.collect()` usage**

- Replace `.collect()` with `.take(limit)` in `runDailyAnalysis.ts` with reasonable limit (e.g., 10000)
- Replace `.collect()` with `.take(limit)` in `listTickers.ts` (or use pagination if needed)

### Phase 2: Data Architecture Improvements

4. **Change botState to append-only pattern**

- Modify `botState.upsert.ts` to always insert new documents instead of patching
- Create `getStateHistory` query for time-series access
- Update `getLatest` to query most recent snapshot
- Update `executor.ts` hydration to use `getLatest`

5. **Refactor performance analyzer**

- Modify `performance-analyzer.ts` to query `analysisReports` instead of recalculating
- Fall back to raw trade calculation only if no reports exist
- Add optional period parameter (24h, 7d, 30d)

### Phase 3: Agent Enhancement

6. **Add agent context tools**

- Create `get_recent_performance` tool: queries `analysisReports` for latest metrics
- Create `get_trade_history` tool: queries recent trades with filters (coin, side, limit)
- Create `get_cadence_statistics` tool: queries `cadenceSummaries` for decision/hold patterns
- Register tools in `trading-agent.ts`

7. **Add timestamp validation**

- Add staleness check in `get_market_info` tool (warn if data > 5s old)
- Add timestamp validation in `compute_signal` tool
- Log stale data warnings in agent runs

8. **Implement parallel ticker processing**

- Modify `live-runner.ts` to use `parallel_tool_calls` when processing multiple tickers
- Batch ticker decision loops together
- Maintain per-ticker locking to prevent race conditions

### Phase 4: Self-Improvement System

9. **Create adaptive strategy parameters**

- Create `computeAdaptiveParams` Convex function (internalMutation)
- Analyze recent performance metrics to suggest parameter adjustments
- Store adaptive suggestions in new `strategyParams` table
- Add tool `get_adaptive_params` for agent to query suggested params

10. **Create specialist agents**

- **MarketAnalysisAgent**: Focused on market data analysis and signal generation
- **RiskAgent**: Evaluates risk/reward, position sizing, portfolio constraints
- **ExecutionAgent**: Handles trade execution logic and validation
- **OrchestratorAgent**: Coordinates specialists using agent-as-tool pattern
- Update `live-runner.ts` to use `OrchestratorAgent` instead of single agent

### Phase 5: Additional Enhancements

11. **Create getStateHistory query**

- Add `getStateHistory` query to `botState/` folder
- Supports time range queries and pagination
- Returns snapshots ordered by timestamp

12. **Enhance cadence dashboard**

- Add time-based aggregation options
- Support multi-coin comparison
- Add performance correlation metrics

## File Changes Summary

**Schema Changes:**

- `convex/schema.ts`: No changes needed (already correct, code needs fixing)

**Convex Function Changes:**

- `convex/functions/cadence/logSummary.ts`: Change `timestamp` arg to `ts`
- `convex/functions/metrics/computeMetrics.ts`: Remove cadence logging, fix `timestamp` → `ts`
- `convex/functions/cron/logCadenceSnapshot.ts`: Fix `timestamp` → `ts`
- `convex/functions/cron/runDailyAnalysis.ts`: Replace `.collect()` with `.take()`
- `convex/functions/tickers/listTickers.ts`: Replace `.collect()` with `.take()`
- `convex/functions/botState/upsert.ts`: Change to append-only (always insert)
- `convex/functions/botState/getLatest.ts`: Query most recent (no change needed)
- `convex/functions/botState/getStateHistory.ts`: New file for history queries
- `convex/functions/metrics/computeAdaptiveParams.ts`: New file for adaptive parameters

**Bot-Core Changes:**

- `bot-core/live-runner.ts`: Fix `timestamp` → `ts`, implement parallel processing
- `bot-core/trading-agent.ts`: Add context tools, timestamp validation
- `bot-core/analysis/performance-analyzer.ts`: Query Convex instead of recalculating
- `bot-core/execution/executor.ts`: Ensure hydration uses correct field names
- `bot-core/strategy/tools.ts`: Add timestamp validation
- `bot-core/agents/market-analysis-agent.ts`: New specialist agent
- `bot-core/agents/risk-agent.ts`: New specialist agent
- `bot-core/agents/execution-agent.ts`: New specialist agent
- `bot-core/agents/orchestrator-agent.ts`: New orchestrator agent

## Testing Strategy

1. Run existing tests to ensure no regressions
2. Test schema migration: verify `ts` field consistency
3. Test duplicate removal: verify single cadence summary per cadence tick
4. Test append-only botState: verify history retention
5. Test agent tools: verify context tools return correct data
6. Test parallel processing: verify concurrent ticker handling
7. Test adaptive params: verify parameter suggestions based on metrics

## Migration Notes

- Schema changes are backward-compatible (field rename only)
- Existing `timestamp` fields in `cadenceSummaries` and `agentRuns` need migration script
- `botState` migration: convert single document to append-only with initial snapshot