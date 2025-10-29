# Hyperliquid Paper-Trading Bot

This repository houses a medium/high-frequency paper-trading stack that:

- Streams Hyperliquid testnet market data in real time.
- Uses the OpenAI Agents SDK (GPT‑4.1) to generate trades via structured tool calls.
- Persists state, telemetry, and audit logs in Convex for dashboards and analysis.

For deeper architectural notes see **AGENTS.md**, implementation conventions in **.codex/rules/**, and the live roadmap in **.codex/implementation-status.md**.

---

## Repository Tour

| Module | Purpose |
| --- | --- |
| `bot-core/market-data/` | Single WebSocket client with backpressure handling, state buffers, and pub/sub hooks. |
| `bot-core/trading-agent.ts` | GPT‑4.1 agent definition, tools (`get_market_info`, `compute_signal`, `execute_trade`), and deterministic prompt. |
| `bot-core/strategy/tools.ts` | Deterministic filters: 20s/90s momentum, volatility floor, cooldowns, support/resistance quantiles, and risk/reward gating. |
| `bot-core/execution/` | Paper execution simulator, risk engine, and Hyperliquid live executor shim. |
| `convex/` | Schema, functions, and cron logic for trades, cadence summaries, agent runs, and KPIs. |
| `scripts/` | CLI utilities (`reset-paper-state`, `summarize-trades`, etc.). |

---

## Prerequisites

- **Node.js 20** or newer.
- **pnpm** package manager (`npm i -g pnpm`).
- An **OpenAI API key** with GPT‑4.1 access.
- A **Convex** account & deployment (cloud or self‑hosted) and the Convex CLI (`npm i -g convex`).
- Hyperliquid credentials (optional — only required for live trading).

---

## Initial Setup

1. **Install dependencies**
   ```bash
   pnpm install
   ```

2. **Create `.env.local`** with at least:
   ```env
   OPENAI_API_KEY=sk-...
   CONVEX_URL=https://<your-project>.convex.cloud
   CONVEX_DEPLOYMENT=prod:<your-deployment>
   # Optional overrides:
   # OPENAI_DECISION_MODEL, OPENAI_ANALYSIS_MODEL
   # RISK_MAX_* , STRATEGY_* , HYPERLIQUID_* ...
   ```
   See the full environment matrix in **AGENTS.md**.

3. **Authenticate Convex (once)**
   ```bash
   pnpm convex login
   ```

4. **Generate Convex bindings & deploy functions**
   ```bash
   npx convex codegen
   npx convex deploy
   ```

5. **Reset the paper portfolio (optional but recommended)**
   ```bash
   pnpm reset:paper
   ```

---

## Running the Bot

Start the paper runner (high cadence ≈1s, medium cadence ≈5 min):
```bash
pnpm exec tsx bot-core/main.ts
```

You’ll see warm-up output and then cadence logs such as:
```
Warming up market data feed for 3000ms before first decision...
Live runner started for BTC, ETH, ... | high cadence 1000ms | medium cadence 300000ms
Live execution DISABLED - paper trading only
```

The agent logs deterministic rationales. Example HOLD output:
```
[high] Agent hold BNB (BNB): Signal: HOLD
  - momentumShort: -0.082%
  - volatility: 0.014%
  - supportLevel: 1099.20 | stopPrice: 1097.95075
  - resistanceLevel: 1100.90 | targetPrice: 1100.90
  - riskRewardRatio: 4.37 (meets threshold)
  - openRiskFraction: 0
  No trade executed. Downward momentum persists and confidence is zero.
```

And a case where risk/reward blocks an entry:
```
No trade executed. The computed risk/reward ratio is below the required threshold, so no entry is permitted.
```

These structured logs surface:

- Short/long momentum
- Volatility & confidence
- Cooldown and open-risk utilisation
- Support/stop & resistance/target levels
- Computed risk/reward ratio and price window (historyDurationSec)

The deterministic filters will only BUY when risk/reward ≥ configured threshold (default 3); otherwise the agent remains in HOLD even if guardrails pass.

---

## Observability & Data

All trades, agent runs, and cadence summaries are persisted to Convex:

| Table | Contents |
| --- | --- |
| `trades` | Paper fills with rationale, filter snapshot, latency, balance/equity/open-risk deltas. |
| `agentRuns` | Tool call traces and raw agent outputs per cadence. |
| `cadenceSummaries` | Decisions, holds, and backpressure metrics per symbol/cadence. |
| `botState` | Rolling balance/equity/positions for restart safety. |

Quick CLI dashboards:

- `pnpm summary:trades` – aggregate realised P&L and balances.
- `pnpm exec tsx scripts/show-agent-runs.ts` (custom) – inspect recent rationales.

For schema/function specifics see `convex/` and **AGENTS.md** (“Agent Loop Overview”).

---

## OpenAI Agent Flow

The trading agent is defined in `bot-core/trading-agent.ts` and adheres to conventions documented in `.codex/rules/agent-sdk-conventions.md`. Key points:

- **Tools**: `get_market_info`, `compute_signal`, `execute_trade`.
- **Deterministic prompt**: enforces snapshot → filters → execution ordering, risk/reward gate, and audit formatting (support/stop, resistance/target, open-risk fraction, riskRewardRatio).
- **Turn limit**: 5 turns per decision (`DEFAULT_MAX_TURNS`) to avoid `MaxTurnsExceeded`.
- **Paper execution**: rejects any BUY that fails deterministic risk/reward or risk guardrails before touching portfolio state.

---

## Testing & Type Safety

Run before deploying:
```bash
pnpm exec tsc --noEmit        # Type checks (ensures test fixtures match StrategySnapshot)
pnpm exec vitest run          # Unit/integration suite
```

Notable coverage:

- Strategy filters (risk/reward, support/resistance) – `bot-core/__tests__/strategy-tools.test.ts`
- Execution/risk engine – `bot-core/__tests__/executor.test.ts`
- Runner cadence behaviour – `bot-core/__tests__/live-runner.test.ts`

---

## Common Workflows

| Goal | Command |
| --- | --- |
| Update Convex bindings after schema change | `npx convex codegen` |
| Deploy Convex functions | `npx convex deploy` |
| Reset paper state | `pnpm reset:paper` |
| Inspect recent trades | `pnpm summary:trades` |
| Launch paper runner | `pnpm exec tsx bot-core/main.ts` |

---

## Further Reading

- **AGENTS.md** – Architecture, instructions, env variables, observability.
- **.codex/rules/agent-sdk-conventions.md** – Agent prompt/tool guardrails and SDK usage.
- **.codex/implementation-status.md** – Current progress, risks, and change log.

Feel free to open an issue or PR if you spot a gap in the deterministic filters, logging, or Convex schema coverage.
