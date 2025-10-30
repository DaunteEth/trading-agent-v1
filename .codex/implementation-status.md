# Implementation Status – Hyperliquid Paper-Trading Bot

## Meta Context
| Field | Value |
| --- | --- |
| Project | Hyperliquid Paper-Trading Bot (Medium/High Frequency) |
| Team | Agent Money – Trading Automation |
| Primary Stakeholders | Strategy: TBD, Engineering: TBD, Data: TBD |
| Last Updated | 2025-10-30 |
| Environments | Convex Prod Deployment (paper), Hyperliquid Mainnet feed (`wss://api.hyperliquid.xyz/ws`) |
| Core Models | GPT-4.1 (decision agent), GPT-4.1 mini (analysis, optional) |
| Source of Truth | Convex tables: `trades`, `analysisReports`, `botState` (with per-trade cadence + balance/equity snapshots) |

## Implementation Plan
| Epic | Description | Owner | Status | Notes |
| --- | --- | --- | --- | --- |
| Market Data Module | WebSocket client for Hyperliquid trades/BBO, resilient reconnection, internal pub-sub | TBD | In progress | Heartbeat watchdog, exponential backoff, configurable drain cadence shipped with test coverage |
| Ticker Registry | Convex-backed ticker metadata, alias resolution, activation events | TBD | In progress | Registry seeds majors + watchlist, integrates with live runner; regression tests for alias fallback queued |
| Trading Agent | GPT-4.1 agent with market info, signal, and execution tools | TBD | In progress | Prompt enforces deterministic signal execution, risk/reward gating, and cadence-specific rationale; tool telemetry captured with cadence tags and maxTurns raised to 5. |
| Strategy Tools | Deterministic signal computations (momentum/volatility); accessible via tool API | TBD | In progress | Adds volatility floor + full-exit momentum thresholds, computes support/resistance snapshots + risk/reward, exposes `targetPositionSize`, and is covered by fresh Vitest scenarios. |
| Execution & Risk | Paper fill simulation, position tracking, risk guardrails, cooldowns | TBD | In progress | Executor enforces per-symbol unit caps, open-risk ceiling, deterministic risk/reward revalidation (default 2:1 floor), adaptive SELL sizing, FIFO lots, and now hydrates in-memory state from Convex `botState` to keep trades/balance in sync. |
| Convex Integration | Schema + mutations/queries for trades, metrics, bot state | TBD | In progress | Trades + cadence logging live, botState upsert/query persist paper portfolio snapshots incl. mark prices + utilisation, generated API references enforced |
| Performance Analyzer | Scheduled review (cron or Node task), KPI computation, optional GPT commentary | TBD | In progress | Analyzer now reports per-market win rates, volatility buckets, drawdown; GPT commentary pending |
| Bot Runner | Event/interval loop, throttle policy, structured logging, error handling | TBD | In progress | High/medium cadence scheduler with global diagnostics in place; next: wire live WS integration gates |
| Observability & Ops | Convex dashboards, tracing hooks, alert thresholds | TBD | Planned | Define telemetry stack + latency alerting thresholds |
| Hold Output Normalization | Deterministic formatting for HOLD rationales, snapshot enrichment (lastPrice) | D. Harris | Completed | Trading agent now emits structured HOLD logs; snapshots include `lastPrice` and a scheduled medium dry-run cron audits formatter drift |

## Feature Status Matrix
| Feature | Build Status | Verification Status | Last Verification | Notes |
| --- | --- | --- | --- | --- |
| Market Data Feed | In progress | Unit tests (2025-10-28) | 2025-10-28 | Mocked WebSocket test verifies subscription flush + reconnection; live WS validation pending |
| Ticker Registry | In progress | Manual validation (2025-10-28) | 2025-10-28 | Convex-backed registry seeds majors + watchlist; automated alias/fallback coverage pending |
| Agent Decision Loop | In progress | Vitest + dry-run (2025-10-29) | 2025-10-29 | Deterministic signal prompt, support/resistance risk gating, and cadence logging; live feed still paper-only |
| Execution Simulator | In progress | Unit tests (2025-10-29) | 2025-10-29 | Executor handles partial exits, realized P/L, and risk/reward pre-checks; add portfolio replay edge cases |
| Convex Logging | In progress | Prod integration (2025-10-28) | 2025-10-28 | Replay test + dry-run logs stored in `agentRuns`; runtime uses generated `api.functions.…` references |
| Performance Review | Scaffolded | Not verified | – | Analyzer cron + metrics stub; hook GPT commentary + utilization |
| Dashboard/Reporting | In progress | Unit tests (2025-10-28) | 2025-10-28 | Cadence summaries + dashboard query exported via Convex functions |
| Hold Decision Logging | Completed | Vitest (2025-10-30) | 2025-10-30 | HOLD outputs now derive from deterministic snapshots; risk/reward, support/resistance, last price, and cron-driven dry runs stay in sync |

## Immediate Next Actions
- Assign engineering owners + due dates for each epic.
- Expand executor coverage to include partial position exits and realized P/L math. ✅
- Record agent prompt QA session + dry-run workflow before hitting live WS. ✅ (`bot-core/dry-run/mock-hyperliquid-run.ts`, `functions/agents/logAgentRun.ts`)
- Document type-safe Convex client usage across bot + tooling. ✅
- Remove reliance on `setAdminAuth` and deploy key for CLI utilities. ✅
- Ship heartbeat + reconnect tests for market data client. ✅
- Add high/medium cadence runner lifecycle with diagnostics. ✅
- Calibrate momentum/volatility thresholds against extended live feed replay before enabling live execution. ✅
- Extend SELL sizing to dynamic fraction of open position once leverage rules settled. ✅
- Add live Hyperliquid integration test harness once sandbox credentials available.
- Add regression tests around equity/open-risk snapshots for multi-lot unwind scenarios (tracked in executor suite TODO).
- Monitor Hyperliquid listings for a BASE perpetual; update symbol aliases when officially listed.
- Add unit coverage for ticker alias resolution and dynamic activation events (registry + live runner).
- Surface analyzer output in dashboard; add alert thresholds once telemetry plan is in place.
- Backtest support/resistance quantiles and risk/reward threshold against live feed archives to tune defaults.
- Schedule medium-cadence dry run to validate new HOLD formatter against live data snapshots; wire regression hook into runner tests. ✅ (cron `mediumCadenceDryRun`)
- Monitor hydration sync telemetry after paper resets; add alerting if Convex snapshots stop advancing.

## Risks & Open Decisions
- Determine acceptable GPT latency budget per trade decision (target < 1.5s).
- Confirm paper capital baseline and risk envelope (max leverage, per-trade cap).
- Decide on cooldown strategy (time-based vs signal-based).
- Select logging strategy (structured JSON logs vs Convex-only).

## Change Log
- 2025-10-28 – Initialized plan with structured status matrix reflecting Hyperliquid + Convex architecture.
- 2025-10-28 – Scaffolded core bot modules (market data, agent, executor, Convex schema) and ran `pnpm test`; lint pending Biome config.
- 2025-10-28 – Formatted repository with Biome, added executor + market data unit tests, and captured Convex codegen dependency on `CONVEX_DEPLOYMENT`.
- 2025-10-28 – Reworked cron scheduling to use `convex/crons.ts` + internal mutation handoff for daily analysis runs.
- 2025-10-28 – Configured Convex deployment (`dev:basic-kangaroo-701`) and regenerated bindings via `pnpm convex:codegen`.
- 2025-10-28 – Added Convex replay integration test covering trade logging and portfolio restoration.
- 2025-10-28 – Extended executor for partial exits + realized P/L, ran production `convex deploy` against `doting-kookabura-652`.
- 2025-10-28 – Logged mocked Hyperliquid dry-run to production Convex (`agentRuns`) using CLI/script workflow.
- 2025-10-28 – Replaced string-based Convex calls with generated API references, removed `setAdminAuth` usage, and fixed TypeScript config for `uuid` typings.
- 2025-10-28 – Implemented market data heartbeat/backoff tuning and multi-cadence live runner with test coverage.
- 2025-10-28 – Added portfolio-aware signal thresholds, updated agent instructions, and refreshed Vitest suite for strategy + runner.
- 2025-10-28 – Persisted paper portfolio state to Convex (`botState`), added trade summary script, and updated docs to reflect reliable P&L tracking with FIFO lot accounting.
- 2025-10-28 – Hardened executor mark pricing (per-asset), enriched trade logs with cadence/balance/equity/open-risk, expanded Convex schema + metrics, and wired analysis to report utilisation + capital state.
- 2025-10-28 – Added chunked Convex reset mutation + `pnpm reset:paper`, defaulted paper balance to 1k USDC, and expanded default market coverage (SOL/BNB/SUI/LINK/ZEC/HYPE) with live symbol validation.
- 2025-10-28 – Introduced Convex-backed ticker registry with dynamic runner activations, extended symbol aliases, and indexed maintenance mutation paths to avoid read-limit faults.
- 2025-10-28 – Implemented volatility floor + adaptive SELL exits, enforced per-coin unit caps and open-risk gating, extended performance analyzer with per-market KPIs, and refreshed docs/tests accordingly.
- 2025-10-29 – Added support/resistance derived risk-reward screening to strategy tools, updated trading-agent prompts/tool wiring (maxTurns=5), refreshed Vitest coverage, and ran `pnpm reset:paper` to baseline the paper portfolio.
- 2025-10-30 – Captured `lastPrice` in strategy snapshots, replaced LLM HOLD prose with deterministic formatter, scheduled medium cadence dry-run cron `mediumCadenceDryRun`, and updated docs/tests accordingly.
- 2025-10-30 – Added Convex-backed portfolio hydration (executor auto-syncs with `botState`), lowered default `STRATEGY_MIN_RISK_REWARD` to 2, and hardened paper reset tooling/logs.
