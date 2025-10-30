# Convex Function Visibility Audit

## Overview
This document tracks the visibility and usage patterns of all Convex functions to ensure proper access control and documentation.

## Public Functions (Queries)
These functions are accessible from bot-core and scripts. They are read-only operations.

### Trades
- **`trades.getRecentTrades`** (query)
  - **Visibility**: Public
  - **Used By**: `performance-analyzer.ts`, diagnostic scripts
  - **Purpose**: Fetch recent trade logs with pagination
  - **Security**: Safe - read-only, paginated

### Market Data
- **`market.getHistoricalPerformance`** (query)
  - **Visibility**: Public
  - **Used By**: `trading-agent.ts`, `adaptive-strategy.ts`, `live-runner.ts`
  - **Purpose**: Get historical trading performance metrics for analysis
  - **Security**: Safe - read-only

- **`market.analyzeMarketContext`** (query)
  - **Visibility**: Public
  - **Used By**: `trading-agent.ts` (via `get_market_context` tool)
  - **Purpose**: Analyze market context, correlations, regime detection
  - **Security**: Safe - read-only, aggregates trade data

### Bot State
- **`botState.getLatest`** (query)
  - **Visibility**: Public
  - **Used By**: `executor.ts`, `performance-analyzer.ts`
  - **Purpose**: Get latest portfolio state snapshot
  - **Security**: Safe - read-only

### Agents
- **`agents.getAgentRuns`** (query)
  - **Visibility**: Public
  - **Used By**: Diagnostic scripts, dashboards
  - **Purpose**: Fetch recent agent run logs
  - **Security**: Safe - read-only

### Cadence
- **`cadence.getCadenceDashboard`** (query)
  - **Visibility**: Public
  - **Used By**: Dashboards, monitoring scripts
  - **Purpose**: Aggregate cadence statistics for display
  - **Security**: Safe - read-only aggregation

- **`cadence.getRecentSummaries`** (query)
  - **Visibility**: Public
  - **Used By**: Dashboards, analysis scripts
  - **Purpose**: Get raw cadence summary entries
  - **Security**: Safe - read-only

### Strategy Parameters
- **`strategyParams.getLatestParams`** (query)
  - **Visibility**: Public
  - **Used By**: `adaptive-strategy.ts`
  - **Purpose**: Get latest adaptive strategy parameters for a coin
  - **Security**: Safe - read-only

### Tickers
- **`tickers.*`** (query functions)
  - **Visibility**: Public
  - **Used By**: `TickerRegistry`
  - **Purpose**: Manage ticker configuration
  - **Security**: Safe - ticker metadata only

## Internal Functions (Mutations)
These functions modify data and should only be called from trusted bot-core code.

### Trades
- **`trades.logTrade`** (mutation)
  - **Visibility**: Internal (bot-core only)
  - **Used By**: `executor.ts`
  - **Purpose**: Log executed trades
  - **Security**: Trusted - validates trade data before logging

### Bot State
- **`botState.upsert`** (mutation)
  - **Visibility**: Internal (bot-core only)
  - **Used By**: `executor.ts`
  - **Purpose**: Update portfolio state snapshot
  - **Security**: Trusted - called after trade execution

### Agents
- **`agents.logAgentRun`** (mutation)
  - **Visibility**: Internal (bot-core only)
  - **Used By**: `live-runner.ts`, `dry-run/mock-hyperliquid-run.ts`
  - **Purpose**: Log agent decision-making runs
  - **Security**: Trusted - logs agent reasoning and tool calls

### Cadence
- **`cadence.logSummary`** (mutation)
  - **Visibility**: Internal (bot-core only)
  - **Used By**: `live-runner.ts`
  - **Purpose**: Log cadence summary statistics
  - **Security**: Trusted - aggregates decision counts

### Strategy Parameters
- **`strategyParams.upsertParams`** (mutation)
  - **Visibility**: Internal (bot-core only)
  - **Used By**: `adaptive-strategy.ts`
  - **Purpose**: Store adaptive strategy parameters
  - **Security**: Trusted - derived from performance metrics

## Scheduled Functions (Cron Jobs)
These run automatically on a schedule.

### Metrics
- **`metrics.computeMetrics`** (internal mutation)
  - **Visibility**: Internal (cron only)
  - **Trigger**: Called by cron jobs
  - **Purpose**: Compute and store aggregate metrics
  - **Security**: Trusted - scheduled computation

### Analysis
- **`cron.runDailyAnalysis`** (internal mutation)
  - **Visibility**: Internal (cron only)
  - **Trigger**: Daily cron job
  - **Purpose**: Run daily performance analysis
  - **Security**: Trusted - scheduled analysis

- **`cron.cadenceSnapshot`** (internal mutation)
  - **Visibility**: Internal (cron only)
  - **Trigger**: Periodic cron job (every 5 minutes)
  - **Purpose**: Record cadence snapshots
  - **Security**: Trusted - scheduled snapshot

- **`cron.mediumCadenceDryRun`** (internal mutation)
  - **Visibility**: Internal (cron only)
  - **Trigger**: Periodic cron job (every 15 minutes)
  - **Purpose**: Insert deterministic HOLD runs for dashboard consistency
  - **Security**: Trusted - scheduled dry runs

## Maintenance Functions
These are for administrative tasks and should be used carefully.

- **`maintenance.resetPaperState`** (mutation)
  - **Visibility**: Internal (scripts only)
  - **Used By**: `scripts/reset-paper-state.ts`
  - **Purpose**: Reset paper trading state
  - **Security**: **CAUTION** - Deletes trade history and resets portfolio

## Recommendations

1. **No External Access Required**: All functions are internal to the bot system. No external API exposure needed.

2. **Function Naming**: All functions follow clear naming conventions:
   - Queries: `get*`, `analyze*`
   - Mutations: `log*`, `upsert*`, `reset*`

3. **Validation**: All mutation functions should validate inputs before database writes.

4. **Error Handling**: All functions should handle errors gracefully and return meaningful error messages.

5. **Pagination**: Queries that return potentially large datasets (like `getRecentTrades`) use pagination.

6. **Future Considerations**:
   - If exposing external API, add authentication middleware
   - Consider rate limiting for public queries
   - Add audit logging for sensitive mutations

