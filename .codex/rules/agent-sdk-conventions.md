# Agent SDK Usage Conventions

The trading agent relies on predictable OpenAI Agents SDK patterns to stay safe, fast, and auditable.

## 1. Models & Instructions
- Default to `gpt-4.1` for trading decisions; use `gpt-4.1-mini` (or faster) for analytics where latency matters more than depth.
- Agent instructions must explicitly cover: risk limits, tool usage order (market info → signal → execute), rationale requirements, and fallback behaviour when data is stale.
- Call out the deterministic risk–reward gate (support/resistance derived stop & target) so the agent never requests execution when the ratio is below the configured threshold.
- Keep prompts short and declarative. Store canonical instructions in `bot-core/trading-agent.ts` and mirror key policies in `AGENTS.md`.

## 2. Tool Integration
- Define tools with `tool()` and Zod schemas. Tool names use snake_case (`get_market_info`).
- Tools should be deterministic and side-effect free except for `execute_trade`, which interacts with the execution module (and must clamp sell size to the portfolio holding).
- Surface structured JSON from tools when the agent needs machine-readable data (e.g. momentum score, cooldown window, support/resistance snapshot, risk/reward ratio). Avoid free-form strings when parsing is required.
- Capture tool latency metrics (start/end timestamps) and forward them to Convex for post-trade analysis.

### Schema Guidelines for OpenAI Compatibility
- **Optional parameters**: Use `z.nullish()` instead of `z.optional()` for OpenAI API compatibility
  - Convert `null` to `undefined` when passing to Convex: `{ param: param ?? undefined }`
- **Complex objects**: Serialize to JSON string instead of passing as nested Zod objects
  - Use `z.string().describe("JSON string of TypeName")` for complex types
  - Parse in execute function: `const obj = JSON.parse(jsonParam) as TypeName`
  - Example: `StrategySnapshot` should be passed as JSON string, not `z.object()`
- **Record types**: Avoid `z.record()` for complex objects; use JSON string serialization instead
- **Type keys**: Ensure all schema properties generate JSON schema with explicit `type` key
  - `z.any()` doesn't work - use explicit types or JSON strings

## 3. Guardrails & Safety
- Set `maxTurns` (≤5) to bound latency and prevent runaway loops (current trading agent limit: 5).
- Attach output guardrails or schema validation when the agent must return structured summaries.
- Use `needsApproval: true` for any tool that could modify configuration, deploy, or send real orders (future live trading scenarios).
- On tool failure or stale data, the agent must return `hold` (no trade). Document this fallback and enforce it in the instructions.
- The runner normalises HOLD logs using the latest `compute_signal` snapshot; that snapshot carries gating flags (`riskRewardGate`, `openRiskGate`, `volatilityGate`, `historyGate`, `momentumGate`) and `rawConfidence` so audit tooling can see why a trade was skipped. Never depend on GPT-authored prose for audit-critical metrics.

## 4. Context Management
- Each run operates statelessly aside from market buffers; no long-lived conversation thread is required.
- When persisting reasoning, log the final rationale string to Convex alongside the trade. Do not store intermediate chain-of-thought.
- For multi-agent analysis (e.g., nightly review agent), share context via Convex queries rather than direct conversation transcripts.

## 5. Error Handling & Telemetry
- Wrap `Runner.run` calls in try/catch and propagate failures to the runner’s logger with enough metadata (coin, filters, reason).
- Retry policy: do not retry the same decision immediately; schedule the next loop and allow cooldown.
- Enable tracing in development via `OPENAI_TRACE=stdout` to inspect tool order; disable in production unless redacted.

## 6. Naming & Location
- Store primary agent definitions in `bot-core/trading-agent.ts`.
- Auxiliary agents (analysis, maintenance) live in `bot-core/analysis-agent.ts` or similar, with documentation in `AGENTS.md`.
- Keep tests for agent prompts/tools in `bot-core/__tests__/` to validate tool schema compatibility.
