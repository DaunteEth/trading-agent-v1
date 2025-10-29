# Project Structure Rules

These conventions keep the Hyperliquid trading bot monorepo predictable and ready for rapid iteration.

## 1. Top-Level Layout
- `bot-core/` — Trading runtime (market data, ticker registry, agent runner, execution, strategy filters, performance analyzer).
- `convex/` — Convex schema, functions, and scheduled jobs. No Convex code lives outside this directory.
- `packages/` — Shared libraries (e.g. utilities, typed config, indicator math). Use hyphen-case names (`indicator-utils`, `logging-tools`).
- `scripts/` — Operational scripts (deployment, seeding, backfills). Scripts must be idempotent and documented.
- `ops/` (optional) — Infrastructure manifests, dashboards, or observability configuration.
- Root config files (`package.json`, `pnpm-workspace.yaml`, `tsconfig.json`, `.env.example`) must stay current with active packages.

## 2. Naming Conventions
- Directories and files are lowercase with hyphens (`market-data.ts`, `performance-analyzer.test.ts`). Avoid camelCase and underscores.
- Group domain logic by capability: `bot-core/market-data/`, `bot-core/execution/`, `bot-core/strategy/`.
- Test files mirror source structure and end with `.test.ts`.
- Exported TypeScript symbols use camelCase; classes use PascalCase.

## 3. Workspace & Tooling
- Use pnpm workspaces; every package declares `"type": "module"` and targets Node 20+.
- Centralise TS config in `tsconfig.base.json`. Package-specific configs extend the base.
- Regenerate Convex types with `pnpm convex:codegen` after schema or function changes; commit updated `_generated` files.

## 4. Environment & Secrets
- Local environment variables live in `.env.local`. Provide `.env.example` with documented keys (see `AGENTS.md`).
- Never commit secrets. For Convex, use `npx convex env set` to push sensitive values.

## 5. Documentation & Status
- Keep `.codex/implementation-status.md` aligned with active epics and verification states.
- Update `AGENTS.md` whenever agent instructions, tools, or strategy filters change.
- Each package includes a short `README.md` describing its API and integration points.
