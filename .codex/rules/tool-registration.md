# Tool Registration Rules

Tools expose deterministic capabilities to the agent. These rules keep them safe, composable, and observable.

## 1. Definition Requirements
- Use `tool()` from `@openai/agents` with explicit `name`, `description`, and Zod `parameters`.
- Names must be snake_case (`compute_signal`, `execute_trade`). Descriptions should state prerequisites and side effects.
- Return structured data when possible (objects or arrays). Include units (`price`, `usd`, `bps`) explicitly.
- Implement the logic in dedicated modules under `bot-core/` (e.g. `bot-core/tools/compute-signal.ts`) to enable testing.

### Schema Validation Checklist
Before deploying a new tool, verify:
- [ ] All parameters use explicit types (`z.string()`, `z.number()`, etc.)
- [ ] Optional parameters use `z.nullish()`, not `z.optional()`
- [ ] Complex objects (>5 fields) are passed as JSON strings: `z.string().describe("JSON of TypeName")`
- [ ] No `z.any()` or `z.record()` for complex nested objects
- [ ] All parameters will generate JSON schema with explicit `type` key
- [ ] Convex calls convert `null` to `undefined`: `param ?? undefined`
- [ ] Tool description mentions if parameters should be JSON strings

## 2. Safety & Risk
- Mark any tool that mutates state outside Convex (future live trading) with `needsApproval: true`.
- `execute_trade` must:
  - Call the execution module, not perform fills inline.
  - Reject trades when risk checks fail and return informative messages.
  - Log the request/response (sans secrets) for observability.
- Tools must read secrets from environment variables via typed config modules—not directly inside tool definitions.

## 3. Convex Integration
- Interact with Convex through the generated client helpers under `bot-core/lib/convex-client.ts`.
- Do not import Convex server files into tool definitions.
- Use generated API references (`api.functions.agents.logAgentRun.logAgentRun`, etc.); never pass string function names.
- When logging trades/metrics, include correlation IDs or timestamps to link tool calls to Convex entries.

## 4. Testing & Documentation
- Provide unit tests covering success, failure, and edge cases (e.g. missing market data, risk limit breach).
- Document each tool briefly in `AGENTS.md` (purpose, inputs, outputs).
- Update `.codex/implementation-status.md` when adding or modifying tools with verification steps.
