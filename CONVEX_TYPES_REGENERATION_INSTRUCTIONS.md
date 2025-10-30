# Convex API Types Regeneration Instructions

## Issue Fixed

All string path workarounds have been replaced with proper API references:
- `bot-core/trading-agent.ts` (2 locations)
- `bot-core/agents/orchestrator.ts` (2 locations)
- `bot-core/live-runner.ts` (1 location)

## Current Status

✅ **Code Fixed**: All files now use `api.functions.market.*` and `api.functions.strategyParams.*`  
⚠️ **TypeScript Errors**: Expected until Convex types are regenerated  
❌ **Runtime Will Fail**: Until Convex types include market and strategyParams modules

## Required Action

**CRITICAL**: Run Convex code generation to regenerate API types:

```bash
cd /Users/daunteharris/.cursor/worktrees/agent-money/Tl8u7
npx convex dev
```

**What this does**:
- Scans `convex/functions/` directory
- Generates `convex/_generated/api.d.ts` with all function types
- Adds `api.functions.market.getHistoricalPerformance` and `api.functions.market.analyzeMarketContext`
- Adds `api.functions.strategyParams.upsertParams` and `api.functions.strategyParams.getLatestParams`

**Expected Result**:
- ✅ TypeScript compilation passes (`pnpm exec tsc --noEmit`)
- ✅ No more "Property 'market' does not exist" errors
- ✅ OpenAI Agents SDK can properly convert Zod schemas to JSON Schema
- ✅ Bot runs without "Invalid schema" errors

## Verification

After running `npx convex dev`:

1. **Check TypeScript**:
   ```bash
   pnpm exec tsc --noEmit
   ```
   Should show zero errors related to `market` or `strategyParams`

2. **Check API Types**:
   ```bash
   grep -A 5 "market\|strategyParams" convex/_generated/api.d.ts
   ```
   Should show imports for market and strategyParams functions

3. **Test Bot**:
   ```bash
   pnpm run dev:bot
   ```
   Should run without schema validation errors

## Why This Fixes The OpenAI Schema Error

**Root Cause Chain**:
1. Missing Convex types → forced use of string paths
2. String paths with `as any` → lost type information
3. Lost type info → OpenAI Agents SDK can't validate Zod schemas
4. Invalid schema conversion → OpenAI API rejects with "Invalid schema" error

**Solution Chain**:
1. Proper API references → TypeScript can validate function signatures
2. Type validation → OpenAI Agents SDK receives correctly typed tools
3. Correct types → Proper Zod→JSON Schema conversion
4. Valid schema → OpenAI API accepts the tool definitions

## Files Changed

- ✅ `bot-core/trading-agent.ts` - Replaced 2 string paths
- ✅ `bot-core/agents/orchestrator.ts` - Replaced 2 string paths  
- ✅ `bot-core/live-runner.ts` - Replaced 1 string path
- ✅ `bot-core/analysis/adaptive-strategy.ts` - Already using API references (no changes needed)

## Compliance

This fix ensures compliance with:
- ✅ `.codex/rules/tool-registration.md` line 22: "never pass string function names"
- ✅ `AGENTS.md` line 25: "Always import generated references when calling from bot or scripts; string paths are prohibited"

