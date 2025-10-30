# Convex Usage Conventions

These rules ensure Convex remains the single source of truth for trades, bot state, and performance analytics.

## 1. Schema & Tables
- Declare all tables in `convex/schema.ts` using `defineSchema`. Required tables:  
  - `trades` — append-only log of simulated fills with rationale and latencies.  
  - `analysisReports` — KPI snapshots and commentary.  
  - `botState` (optional) — persisted portfolio snapshot for fast restarts.  
  - `tickers` — canonical ticker registry (Hyperliquid alias, active flag, listing status, subscription preferences).  
- Use descriptive field names (`fillPrice`, `side`, `latencyMs`, `filters`) and validators from `convex/values`.
- Add indexes before querying on a field (`.index("by_coin_ts", ["coin", "ts"])`) to avoid scans; bulk maintenance mutations (like `resetPaperState`) must stream through indexed ranges (`trades.by_ts`, `analysisReports.by_ts`, `cadenceSummaries.by_ts`, `tickers.by_symbol`) rather than performing full-table scans.

## 2. Functions
- Split functions by responsibility:  
  - `functions/log-trade.ts` exports `logTrade` (mutation) and related helpers.  
  - `functions/get-trades.ts` exports paginated queries (use `.paginate(50)` rather than `.collect()`).  
  - `functions/compute-metrics.ts` hosts analysis mutations/actions callable by cron.  
- Use `mutation`, `query`, `action`, `internalMutation`, `internalAction`, etc., from `./_generated/server` with object syntax:
  ```ts
  export const logTrade = mutation({
    args: { trade: v.object(/* … */) },
    handler: async (ctx, args) => { /* … */ },
    returns: v.null(),
  });
  ```
- **Actions vs Mutations**:
  - Use `action` or `internalAction` when you need to make external HTTP requests (e.g., OpenAI API, external webhooks)
  - Use `mutation` or `internalMutation` for database-only operations
  - Actions can call queries and mutations via `ctx.runQuery()` and `ctx.runMutation()`
  - **Node.js Runtime**: Add `"use node"` directive at the top of files that need Node.js APIs (crypto, fs, etc.) or external libraries like `@openai/agents`
  - Example: Analysis agent calls must be in actions with `"use node"` directive
- Always validate arguments and return shapes. Avoid untyped `any`.

## 3. Calling Conventions
- Client code must call Convex via generated API references (e.g., `api.trades.logTrade.logTrade`), never by importing server files or passing string paths.
- When logging trades, **await critical mutations** (`logTrade`) to ensure they complete before continuing. Non-critical state updates can be fire-and-forget with error handling.
- For scheduled jobs, register cron tasks in `convex.json` and import functions from `convex/cron/*`.
- Always add `.catch()` handlers to fire-and-forget mutations to prevent unhandled rejections.

## 4. Performance & Safety
- No full-table scans in production paths. Always filter via index or range queries.
- Use pagination for dashboards and analytics; avoid returning more than 200 documents per request.
- Persist agent rationale and filter outputs as strings or JSON to maintain auditability.
- When recalculating derived metrics, write to a separate table (`analysisReports`) instead of mutating historical trades.

## 5. Cron Job Best Practices
- Use `crons.daily()` for comprehensive daily reports (midnight UTC)
- Use `crons.interval()` for periodic monitoring (15 minutes to 6 hours)
- Avoid intervals <15 minutes unless critical for trading decisions
- Cron handlers should be `internalMutation` for data modification
- Log cron execution to `analysisReports` or dedicated table for audit trail
- Current schedule:
  - `dailyAnalysis`: Once daily (midnight UTC) - Comprehensive performance metrics
  - `cadenceSnapshot`: Every 15 minutes - Cadence decision/hold snapshots
  - `mediumCadenceDryRun`: Every 15 minutes - Deterministic HOLD runs for dashboard stability
  - `strategyAnalysis`: Every 6 hours - Automated strategy parameter review and adjustment

## 6. Environment & Deployment
- Regenerate Convex client typings with `pnpm convex:codegen` whenever schema or functions change.
- Deploy via `pnpm convex:deploy` using environment variables defined in `.env.local` (never hardcode keys).
- Store test and production deployments separately; `CONVEX_DEPLOYMENT_ENV` should differentiate them.
- The shared `ConvexHttpClient` must run without private `setAdminAuth` casts; if privileged access is required, wrap logic in Convex actions that enforce auth server-side.
