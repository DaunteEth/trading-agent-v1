# Context Management Rules

Even though the trading agent operates in short bursts, we persist enough context to explain decisions and recover quickly.

## 1. Session Scope
- Each trading run (per asset) is stateless beyond market buffers. Do not reuse conversational history between runs.
- Persist decision artefacts (rationale, filters, latency) in Convex’s `trades` table for audit and replay.

## 2. Data Retention
- Store the agent’s final rationale string and filter snapshot with each trade. Do not persist intermediate chain-of-thought.
- Maintain rolling market buffers (last N trades/BBO updates) in memory only. On restart, reconstruct buffers from fresh WebSocket snapshots.
- If additional context is needed (e.g. analysis summary), write to dedicated tables (`analysisReports`).

## 3. Token & Latency Management
- Keep prompts minimal (<150 tokens) by excluding historical conversation. The agent should rely on tool outputs for state.
- If a cooldown prevents immediate re-entry, encode that fact in the filters returned by `compute_signal` instead of carrying conversational memory.

## 4. Multi-Agent Coordination
- Analysis agents should query Convex directly rather than expect streaming context from the trading agent.
- When the analyzer generates commentary, store it in `analysisReports` and reference trade IDs for traceability.

## 5. Privacy & Compliance
- Avoid storing API keys, secret configs, or wallet addresses in any Convex table.
- Apply retention policies (e.g. archive trade logs after 90 days) via Convex scheduled jobs if required by compliance.

## 6. Testing
- Write integration tests that simulate a trade, assert that Convex received rationale/filter data, and ensure restart procedures rebuild state from logs.
