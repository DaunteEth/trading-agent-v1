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
- Use `mutation`, `query`, `action`, `internalMutation`, etc., from `./_generated/server` with object syntax:
  ```ts
  export const logTrade = mutation({
    args: { trade: v.object(/* … */) },
    handler: async (ctx, args) => { /* … */ },
    returns: v.null(),
  });
  ```
- Always validate arguments and return shapes. Avoid untyped `any`.

## 3. Calling Conventions
- Client code must call Convex via generated API references (e.g., `api.functions.trades.logTrade.logTrade`), never by importing server files or passing string paths.
- When logging trades, execute mutations asynchronously (`void convexClient.mutation(...)`) but capture and log errors.
- For scheduled jobs, register cron tasks in `convex.json` and import functions from `convex/functions/cron/*`.

## 4. Performance & Safety
- No full-table scans in production paths. Always filter via index or range queries.
- Use pagination for dashboards and analytics; avoid returning more than 200 documents per request.
- Persist agent rationale and filter outputs as strings or JSON to maintain auditability.
- When recalculating derived metrics, write to a separate table (`analysisReports`) instead of mutating historical trades.

## 5. Environment & Deployment
- Regenerate Convex client typings with `pnpm convex:codegen` whenever schema or functions change.
- Deploy via `pnpm convex:deploy` using environment variables defined in `.env.local` (never hardcode keys).
- Store test and production deployments separately; `CONVEX_DEPLOYMENT_ENV` should differentiate them.
- The shared `ConvexHttpClient` must run without private `setAdminAuth` casts; if privileged access is required, wrap logic in Convex actions that enforce auth server-side.
