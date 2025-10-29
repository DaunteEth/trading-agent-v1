# Agent System Overview

This document explains how our Hyperliquid paper-trading bot uses the OpenAI Agents SDK alongside Convex to orchestrate data-driven decisions, execute simulated trades, and analyse performance.

## Purpose
- Run a medium/high-frequency trading workflow against Hyperliquid mainnet data while keeping execution in paper-trading mode.
- Centralise state and trade telemetry in Convex for durability, dashboards, and post-trade analysis.
- Encode strategy intent and risk policy through agent instructions, structured tool calls, and deterministic TypeScript modules.

## Architecture
1. **Market Data Service** (`bot-core/market-data.ts`)  
   Manages the single Hyperliquid WebSocket connection, subscriptions (trades, BBO, optional L2), heartbeat handling, and pub-sub dispatch to downstream consumers. Startup resolves the configured symbol list against the live perp universe so additional markets (SOL, BNB, SUI, LINK, ZEC, HYPE, etc.) can run concurrently while logging when a requested symbol is unavailable.
2. **Ticker Registry** (`bot-core/lib/tickers.ts`)  
   Central catalogue for tradable tickers. Tracks canonical symbol, Hyperliquid feed alias, active/inactive status, listing availability, and subscription preferences. Persists to the Convex `tickers` table, reconciles against `metaAndAssetCtxs`, and emits activation events that drive WebSocket subscriptions in the live runner.
3. **Agent Runner** (`bot-core/trading-agent.ts`)  
   Wraps GPT-4.1 with tightly scoped instructions and three primary tools (`get_market_info`, `compute_signal`, `execute_trade`). Responsible for generating trade intents and rationale. Max turns are capped at five (both runner default and per-run override) so the agent can perform volatility/risk re-checks without tripping `MaxTurnsExceededError`.
4. **Strategy Filters** (`bot-core/strategy/tools.ts`)  
   Houses deterministic signal generation (20s/90s momentum windows, log-return volatility caps, cooldown handling, portfolio-aware SELL gating, and support/resistance derived risk–reward screening) used by the agent through tool calls. Filters are configurable and unit-tested.
   - Snapshots now include `lastPrice`, explicit risk/reward gate flags, and are the sole source for HOLD rationales.
5. **Execution & Risk Module** (`bot-core/execution/executor.ts`)  
   Simulates fills at best available price, enforces per-ticker unit caps, open-risk guardrails, and FIFO lot accounting. BUY requests are rejected when `openRisk / equity` breaches the configured ceiling or the deterministic risk–reward check fails; SELL requests can scale beyond the nominal 0.1 lot to flatten exposure or fully exit when long-horizon momentum deteriorates.
   - Each trade snapshot now captures `cadence`, `balanceAfter`, `equityAfter`, `openRiskAfter`, and the full post-trade lot stack so Convex mirrors in-memory state.
   - Portfolio state maintains per-asset mark prices so open risk/equity stay accurate between trades.
6. **Convex Backend** (`convex/`)  
   Provides schema (`schema.ts`), logging mutations (`trades/logTrade.ts`, `agents/logAgentRun.ts`), queries (`trades/getRecentTrades.ts`, `agents/getAgentRuns.ts`, `cadence/getCadenceDashboard.ts`), and scheduled analysis jobs (`metrics/computeMetrics.ts`). Acts as the source of truth for trade history, agent rationales, cadence summaries, and KPIs. Always import generated references when calling from bot or scripts; string paths are prohibited.
7. **Performance Analyzer** (`bot-core/performance-analyzer.ts` + Convex cron)  
   Periodically computes KPIs, optionally invokes a GPT-4.1 mini analysis tool, and stores results in `analysisReports`. Summaries now include utilisation, open risk, equity, and balance sourced from the latest `botState` snapshot.

## Agent Loop Overview
1. The market data service buffers trades/BBO and surfaces backpressure metrics. Heartbeats and reconnect backoff keep the feed healthy.
2. The live runner schedules both high (default 1s) and medium (default 5min) cadences, throttling or skipping when backpressure spikes.
3. Each cadence triggers `runDecisionLoop`. High cadence targets tactical fills, medium cadence reviews broader state and logs rich `HOLD` rationales with signal diagnostics; both cadences write to Convex.
4. The execution module validates risk (unit caps, open-risk ceiling, volatility floor, support/resistance risk–reward) before simulating paper fills, then updates portfolio state and records the action. SELL signals may expand size automatically to achieve the recommended target exposure.
5. Agent rationales emitted to the logs must surface support/stop, resistance/target, open-risk utilisation, and the deterministic risk–reward score so downstream monitors can audit every decision. HOLD outputs are now normalised by the runner using the latest `compute_signal` snapshot, guaranteeing the printed metrics (including `lastPrice`) match the deterministic filters rather than GPT paraphrasing.
6. Convex stores trades, agent runs, and cadence summaries so dashboards and analyzers have consistent sources.
7. Analysis jobs (and dashboards) read Convex data to compute KPIs, which inform prompt updates and manual oversight.
8. A scheduled Convex cron (`mediumCadenceDryRun`) inserts deterministic HOLD runs every 15 minutes so dashboards and audits can verify formatter stability without relying on live market triggers.

## Cadence Monitoring Dashboard
- `cadenceSummaries` (Convex) stores per-cadence decision counts and backpressure snapshots.  
- `functions/cadence/getCadenceDashboard` returns aggregated metrics for a coin + lookback window (suitable for charts/kpis).  
- `functions/cadence/getRecentSummaries` exposes raw rows for time-series overlays.  
- A cron (`cadenceSnapshot`) emits medium cadence snapshots every five minutes using the runner's global diagnostics.  
- UI hooks should call `api.functions.cadence.getCadenceDashboard` and format for display (e.g., decisions vs holds, avg queue length, drop rate).  
- For spreadsheet-style exports, query `getRecentSummaries` and pivot by cadence to compute P/L overlays, volumes, etc.

## Environment Variables
| Variable | Required | Purpose |
| --- | --- | --- |
| `OPENAI_API_KEY` | Yes | Authenticates GPT-4.1 decision and analysis agents. |
| `OPENAI_DECISION_MODEL` | Optional | Override model for the trading agent (default `gpt-4.1`). |
| `OPENAI_ANALYSIS_MODEL` | Optional | Model for performance commentary (default `gpt-4.1-mini`). |
| `CONVEX_DEPLOYMENT` | Yes | Convex deployment slug for `npx convex` and runtime clients. |
| `CONVEX_URL` | Yes | Convex cloud URL used by bot services. |
| `CONVEX_DEPLOY_KEY` | Optional | Grants authenticated CLI access for `npx convex` workflows (not required by runtime clients). |
| `HYPERLIQUID_WS_URL` | Yes | WebSocket endpoint; default `wss://api.hyperliquid.xyz/ws`. |
| `HYPERLIQUID_REST_URL` | Optional | REST endpoint for snapshot fallbacks. |
| `HYPERLIQUID_COINS` | Optional | Comma-separated list of canonical symbols to toggle active in the ticker registry (defaults to BTC, ETH, SOL, BNB, SUI, LINK, ZEC, HYPE; BASE remains watchlisted). |
| `HYPERLIQUID_HIGH_CADENCE_MS` | Optional | Override high cadence interval (default 1000 ms). |
| `HYPERLIQUID_MEDIUM_CADENCE_MS` | Optional | Override medium cadence interval (default 300000 ms). |
| `HYPERLIQUID_ENABLE_EXECUTION` | Optional | When `true` and credentials set, enables live order placement. |
| `HYPERLIQUID_PRIVATE_KEY`/`HYPERLIQUID_WALLET_ADDRESS` | Optional | Required for live execution (keep secure). |
| `RISK_MAX_OPEN_RISK_FRACTION` | Optional | Upper bound on `openRisk / equity` before new BUYs are blocked (default `0.35`). |
| `RISK_SELL_FLATTEN_FRACTION` | Optional | Fraction of the current position the executor will unwind on SELL signals (default `0.75`). |
| `RISK_MAX_UNITS_BY_SYMBOL` | Optional | Comma-separated per-ticker unit caps (e.g. `SUI:1.0,SOL:0.6,DEFAULT:inf`). |
| `STRATEGY_VOLATILITY_FLOOR` | Optional | Minimum realized volatility required before BUY/SELL signals can fire (default `0.0003`). |
| `STRATEGY_SELL_FULL_EXIT_MOMENTUM_LONG` | Optional | Long-window momentum threshold that triggers full exits (default `0.001`). |
| `STRATEGY_MIN_LOT_SIZE` | Optional | Minimum paper trade lot size (default `0.1`). |
| `STRATEGY_MIN_SAMPLES` | Optional | Minimum price samples required before compute_signal will emit a BUY/SELL (default `120`). |
| `STRATEGY_SR_LOOKBACK_SAMPLES` | Optional | Trade history sample cap for support/resistance quantiles (default `240`). |
| `STRATEGY_SUPPORT_PERCENTILE` | Optional | Quantile (0–0.5) used to derive local support levels for stop placement (default `0.15`). |
| `STRATEGY_RESISTANCE_PERCENTILE` | Optional | Quantile (0.5–1) used to derive resistance for target placement (default `0.85`). |
| `STRATEGY_MIN_RISK_REWARD` | Optional | Minimum risk/reward ratio required before a BUY is allowed (default `3`). |
| `STRATEGY_MIN_RISK_DISTANCE_PCT` | Optional | Minimum stop distance expressed as a percentage of price (default `0.0005`). |

## Development Notes
- Run `pnpm dev:bot` (planned) to start the runner with live WS data; ensure unit tests (`pnpm exec vitest run`) pass before enabling live execution.
- Use `pnpm exec tsx scripts/test-strategy.ts` to sanity-check live-feed momentum, volatility, and signal output before letting the agent trade.
- Bot state snapshots (balance, realized P&L, open risk, per-coin positions) are persisted to Convex after every paper trade; inspect with `pnpm summary:trades` or by querying `api.functions.botState.getLatest`.
- The ticker registry persists in the Convex `tickers` table. Use the `TickerRegistry` helper or call `api.functions.tickers.updateTickerState` to activate/deactivate markets without redeploying; `HYPERLIQUID_COINS` provides an override at boot.
- `pnpm summary:trades` includes aggregate realised P&L per market plus the latest paper balance/equity taken directly from Convex logs.
- HOLD logs printed by the live runner come from the deterministic formatter in `trading-agent.ts`; if the agent outputs free-form rationale, the runner replaces it with snapshot-derived metrics to avoid hallucinated risk/reward numbers.
- Convex cronjobs: `dailyAnalysis`, `cadenceSnapshot`, and `mediumCadenceDryRun` (new) – ensure the cron worker is deployed whenever you reset the Convex project so scheduled dry runs continue feeding dashboards.
- Use `pnpm reset:paper [--balance <usd>] [--chunk <size>]` to wipe historic trades, cadence summaries, agent runs, and refresh the paper balance (defaults to 1000 USDC). Ensure no live runner is active while resetting; the script iteratively clears in convex-safe chunks and repopulates `botState`.
- When prompting the trading agent manually, ensure final trade confirmations use the real coin ticker (e.g., `Executed BUY 0.1 ETH`) so downstream parsers and logs stay consistent.
- Always verify paper trading behaviour before setting `HYPERLIQUID_ENABLE_EXECUTION=true`. Capital tracking relies on the paper portfolio unless you explicitly enable live fills.
- If the paper portfolio hits the configured open-risk ceiling or unit caps, BUY attempts will log a rejection. Adjust `RISK_MAX_OPEN_RISK_FRACTION`/`RISK_MAX_UNITS_BY_SYMBOL` in `.env.local` for different headroom during simulations.
- `runPerformanceAnalysis` now reports per-market win rates, volatility buckets, and drawdown statistics in addition to balance/open-risk snapshots.
- `getCadenceDashboard` provides a dashboard-ready snapshot (decisions, holds, average backpressure) for any coin/window; wire into your monitoring layer per existing UI conventions.
- `getRecentSummaries` returns raw cadence rows for building charts.
- Cron job `cadenceSnapshot` records medium cadence/backpressure every five minutes from the runner’s global diagnostics.
- `pnpm exec tsx bot-core/main.ts` starts the runner (paper mode by default) with the configured cadences.
