# Hyperliquid Paper Bot – Trade Log Review (Convex Prod)

## Context & Inputs
- Trading loop per [AGENTS.md](../../AGENTS.md) uses `compute_signal` (20s/90s momentum, 0.1% volatility ceiling) and `executePaperTrade` with FIFO lots recorded in Convex (`trades`, `agentRuns`, `botState`).  
- Live orchestration (`bot-core/live-runner.ts`) is now backed by the ticker registry (`bot-core/lib/tickers.ts`), subscribing each active symbol to trades + BBO and emitting decision cadences.
- Paper risk config (`bot-core/lib/config.ts`) retains `maxPositionPct = 0.2` and `maxNotional = 5000`, while starting balance is 1000 USDC.
- Production data pulled via `ConvexHttpClient` (`bot-core/analysis/trades-export.json`, `agent-runs-export.json`) covering 898 trade events and 1000 agent runs from deployment `doting-kookabura-652`.  
  *Convex import uses indexed queries in line with project rules (`.codex/rules/convex-conventions.md`).*
- Hyperliquid feed semantics referenced from official WebSocket docs (trades/BBO payloads, subscribe/unsubscribe flows) [[hyperliquid-docs](https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/websocket/subscriptions)].

> Note: Attempts to enrich external research via Exa resulted in HTTP 402 (payment required), so analysis relies on in-house logs + official Hyperliquid references.

## Portfolio-Level Findings
- **Realized P/L**: −6.80 across 419 closing sells (wins 163, losses 256). Median close −0.00117; worst loss −0.67 (BNB), best gain +0.778 (ZEC).
- **Capital posture**: Balance decayed from 995 → 596 USDC while equity stayed ~994, signalling heavy capital lock-up in longs (openRisk avg 243, max 529) without matching realized gains.
- **Cadence mix**: `high` cadence produced 735 trades (−5.26 PnL); `medium` cadence 125 trades (−0.90); 38 trades lack cadence tagging (legacy logging bug).
- **Ticker exposure** (max position size after fill):
  - SUI max 2.5 contracts (avg 0.53) due to low price vs per-coin notional checks.
  - SOL avg 0.41 (max 1.0), ZEC avg 0.31 (max 0.6), LINK avg 0.39 (max 1.3), HYPE avg 0.21, BNB constrained to 0.1.
- **Win rate by coin**:
  | Coin | Trades | Wins | Losses | Win% | Realized PnL |
  | --- | --- | --- | --- | --- | --- |
  | BNB | 63 | 9 | 20 | 14% | −1.060 |
  | HYPE | 168 | 42 | 40 | 25% | +0.423 |
  | LINK | 141 | 22 | 42 | 16% | −0.163 |
  | SOL | 177 | 33 | 51 | 19% | −4.027 |
  | SUI | 183 | 23 | 55 | 13% | −0.047 |
  | ZEC | 166 | 34 | 48 | 20% | −1.926 |

## Signal Behaviour
- Filters always log `confidence: 100` for BUY/SELL decisions; HOLD decisions (587/1000 agent runs) set confidence to 0, typically triggered by low momentum/noise yet cadence loop still fires each second.
- Volatility gating is one-sided (cap at 0.1%). Empirically, trades executed in **very low volatility buckets (<0.03%) average −0.025 PnL**, while trades in 0.03–0.1 % show positive mean PnL (+0.007 to +0.016). A missing lower bound allows accumulation during flat regimes.
- Momentum buckets show diminishing returns at higher magnitudes: absolute short-term momentum between 0.001–0.002 correlates with the steepest losses (avg −0.057), indicating trend-chasing exits that arrive too late.
- SELL executions rarely flatten exposure; `positionSizeAfter` remains non-zero (avg 0.27 contracts after a closing trade), so inventory bleeds down gradually instead of resetting when the signal flips.

## Agent / Tool Metrics
- `agent-runs-export.json`: 1000 runs evenly distributed across 8 ticker symbols (plus BTC/ETH). Tool call latency mean 0.18 ms (max 2 ms) — negligible relative to cadence.
- HOLD rationales emphasize “confidence 0” with mentions of “low volatility” (571) and “cooldown” (90). 23 runs flag stale market data.
- 38 trades missing `cadence` stems from early executor logs predating the `LiveRunner` integration; diagnostics should enforce cadence tagging before enqueuing Convex writes.

## Issues & Opportunities
1. **Volatility Floor Missing**  
   Strategy only enforces an upper bound (`<= 0.1%`). Logs show the bot repeatedly buying in 0.01–0.02% regimes and eventually exiting at a loss. Introduce a `VOLATILITY_MIN` (e.g. 0.03%) or require volatility z-score vs recent history. Update `computeStrategySnapshot` to short-circuit if volatility is below the floor.
2. **Partial Unwinds Inflate Drawdowns**  
   Executions trim 0.1 lots per SELL but leave substantial residual size (SUI >2.0). Implement adaptive sizing:  
   - When signal flips to SELL and momentumLong is strongly negative, close a fixed fraction (e.g. 50–75%) or entire position if cost basis exceeded.  
   - Add per-coin unit ceilings to `executePaperTrade` (e.g. max contracts per asset) since notional checks allow large quantity on low-priced coins.
3. **Open Risk Guardrail Underused**  
   `openRisk` averages 243 (>24% of equity) with peaks >50%. Add a pre-trade guard to block new buys when `openRisk >= risk.maxPositionPct * portfolio.equity` or when botState shows util≥0.35. The performance analyzer already computes utilisation — wire that signal into decision prompts or cooldown logic.
4. **Cadence Throttling for HOLD Loops**  
   High cadence keep calling the agent even with confidence=0. Two options:  
   - In `LiveRunner.tick`, skip prompts if last signal snapshot was HOLD and |momentumShort| < threshold.  
   - Increase medium cadence coverage and emit HOLD rationales only once per cooling window to reduce noise in Convex.
5. **Logging Hygiene**  
   - Ensure executor sets `cadence` default to `"high"` when undefined; backfill earlier trades if analysis relies on this field.  
   - Store parsed filter JSON in Convex (or at least restructure `filters` string) to avoid repeated JSON parsing downstream.  
   - Consider logging `positionSizeBefore` to quantify scaling decisions more clearly.
6. **Performance Analyzer Enhancements**  
   Current module uses last 100 trades. Extend to compute per-ticker win rates, volatility buckets, and drawdown metrics, mirroring insights above. Schedule via Convex cron (`convex/crons.ts`) to generate daily `analysisReports`.
7. **Risk Config Tuning**  
   Review `config.risk.maxNotional` (5000) vs actual balance. For paper testing, lower to align with 20% equity cap (e.g. 250) so low-priced assets cannot accumulate outsized unit counts. Pair with ticker registry metadata to set per-asset multipliers.

## Recommended Next Steps
- [ ] Update `computeStrategySnapshot` to require `volatility >= 0.0003` and to scale SELL confidence by residual position size, then unit-test edge cases in `strategy-tools.test.ts`.
- [ ] Enhance `executePaperTrade` with per-coin unit caps and “flatten-on-flip” logic (close remainder when SELL triggered after recent BUY). Add regression coverage in `executor.test.ts`.
- [ ] Introduce open-risk gate in `LiveRunner` (skip BUY requests when `portfolio.openRisk / equity` exceeds configurable ceiling) and validate via integration test replay (`__tests__/integration/replay-trades.test.ts`).
- [ ] Patch logging to guarantee `cadence` field and optionally store structured filter data; re-run `npx convex codegen/deploy`.
- [ ] Extend `performance-analyzer.ts` to fetch full-day histories, compute bucketed KPIs, and publish summary to Convex (`analysisReports`) for downstream dashboards.
- [ ] Re-run paper session after changes; export refreshed Convex logs to confirm improved PnL distribution and reduced capital lock-up.

Maintaining these guardrails aligns with project conventions (`.codex/rules/index.md`) and should boost realised returns while keeping hyperliquid-specific plumbing (ticker registry, WS subscriptions, Convex persistence) intact.

## Implementation Follow-up (2025-10-28)
- Strategy filters now enforce a configurable volatility floor and expose `targetPositionSize` to recommend flatten or full exits; SELL confidence scales with remaining inventory.
- `executePaperTrade` blocks BUYs when open-risk utilization breaches `RISK_MAX_OPEN_RISK_FRACTION`, respects per-symbol unit caps, and expands SELL orders to honour the snapshot target.
- Trading agent/tooling clamps BUY sizing, leverages new snapshot metadata, and instructions note that SELLs may auto-scale.
- Performance analyzer surfaces per-market win rates, volatility buckets, and drawdown metrics for dashboards.
- Tests refreshed (`strategy-tools`, `executor`, `integration/replay-trades`) to cover adaptive sizing; Convex codegen/deploy executed post-change.
