# Hyperliquid Paper-Trading Bot

A production-grade cryptocurrency trading bot using OpenAI Agents SDK (GPT-4.1), Hyperliquid DEX, and Convex for real-time market data processing, automated trading decisions, and comprehensive performance analytics.

## 📋 Table of Contents

- [Overview](#overview)
- [Architecture](#architecture)
- [Prerequisites](#prerequisites)
- [Installation & Setup](#installation--setup)
- [Credentials & Configuration](#credentials--configuration)
- [Starting the System](#starting-the-system)
- [Agents Overview](#agents-overview)
- [Bot-Core Structure](#bot-core-structure)
- [Convex Backend](#convex-backend)
- [UI Dashboard](#ui-dashboard)
- [Cron Jobs](#cron-jobs)
- [Self-Improvement System](#self-improvement-system)
- [Tools & Functions](#tools--functions)
- [Development Scripts](#development-scripts)
- [Testing](#testing)
- [Documentation References](#documentation-references)

---

## Overview

This system implements a medium/high-frequency paper-trading bot that:

- **Streams real-time market data** from Hyperliquid mainnet via WebSocket
- **Generates trading decisions** using GPT-4.1 agents with structured tool calls
- **Executes paper trades** with risk management and dynamic lot sizing
- **Self-improves** through adaptive strategy parameters based on performance
- **Visualizes performance** via real-time reactive dashboard
- **Persists all data** in Convex for durability, analytics, and audit trails

### Supported Pairs

Currently trading **8 cryptocurrency pairs**:
- BTC (Bitcoin)
- ETH (Ethereum)
- SOL (Solana)
- BNB (Binance Coin)
- SUI (Sui)
- LINK (Chainlink)
- ZEC (Zcash)
- HYPE (Hyperliquid)

---

## Architecture

```
┌─────────────────────────────────────────────────────────────┐
│                     SYSTEM ARCHITECTURE                      │
└─────────────────────────────────────────────────────────────┘

┌─────────────────┐     ┌──────────────────┐     ┌─────────────┐
│  Hyperliquid    │────▶│  Market Data     │────▶│  Trading    │
│  WebSocket      │     │  Service         │     │  Agents     │
└─────────────────┘     └──────────────────┘     └─────────────┘
                                                           │
                                                           ▼
┌─────────────────┐     ┌──────────────────┐     ┌─────────────┐
│  Convex Cloud   │◀────│  Execution       │◀─────│  Strategy   │
│  Database       │     │  Engine          │     │  Filters     │
└─────────────────┘     └──────────────────┘     └─────────────┘
         │
         ▼
┌─────────────────┐     ┌──────────────────┐
│  UI Dashboard   │◀────│  Analytics &     │
│  (React/Vite)   │     │  Self-Improve    │
└─────────────────┘     └──────────────────┘
```

### Key Components

1. **Market Data Service** (`bot-core/market-data/`) - Single WebSocket connection, backpressure handling
2. **Trading Agents** (`bot-core/agents/`) - Multiple specialized agents for decision-making
3. **Strategy Engine** (`bot-core/strategy/`) - Deterministic filters and signal generation
4. **Execution Engine** (`bot-core/execution/`) - Paper trade simulation with risk management
5. **Convex Backend** (`convex/`) - Persistent storage, queries, mutations, cron jobs
6. **UI Dashboard** (`ui/`) - Real-time reactive dashboard with Convex subscriptions

---

## Prerequisites

- **Node.js 20+** (LTS recommended)
- **pnpm** package manager (`npm i -g pnpm`)
- **OpenAI API Key** with GPT-4.1 access
- **Convex Account** (free tier available at [convex.dev](https://convex.dev))
- **Hyperliquid Credentials** (optional - only for live trading)

---

## Installation & Setup

### 1. Clone & Install Dependencies

```bash
git clone <repository-url>
cd agent-money
pnpm install
```

### 2. Create `.env.local`

Create `.env.local` in the project root with the following variables:

```env
# OpenAI Configuration (Required)
OPENAI_API_KEY=sk-...
OPENAI_DECISION_MODEL=gpt-4.1          # Optional, defaults to gpt-4.1
OPENAI_ANALYSIS_MODEL=gpt-4.1-mini    # Optional, defaults to gpt-4.1-mini

# Convex Configuration (Required)
CONVEX_URL=https://<your-project>.convex.cloud
CONVEX_DEPLOYMENT=prod:<your-deployment>
CONVEX_DEPLOY_KEY=...                 # Optional, for CLI workflows

# Hyperliquid Configuration
HYPERLIQUID_WS_URL=wss://api.hyperliquid.xyz/ws      # Default
HYPERLIQUID_REST_URL=https://api.hyperliquid.xyz     # Optional
HYPERLIQUID_COINS=BTC,ETH,SOL,BNB,SUI,LINK,ZEC,HYPE # Optional, defaults to all 8 pairs

# Trading Cadence (Optional)
HYPERLIQUID_HIGH_CADENCE_MS=60000     # Default: 60000ms (1 minute) - optimized for signal quality
HYPERLIQUID_MEDIUM_CADENCE_MS=300000  # Default: 300000ms (5 minutes) - strategic review

# Risk Management (Optional)
RISK_MAX_OPEN_RISK_FRACTION=0.35      # Max openRisk/equity ratio
RISK_SELL_FLATTEN_FRACTION=0.75       # Position reduction on SELL
RISK_MAX_UNITS_BY_SYMBOL=SUI:1.0,SOL:0.6,DEFAULT:inf
RISK_MAX_NOTIONAL=1000                # Max USD per trade

# Strategy Parameters (Optional)
STRATEGY_VOLATILITY_FLOOR=0.0003       # Minimum volatility for signals
STRATEGY_MIN_TRADE_NOTIONAL=50        # Minimum USD per trade
STRATEGY_TARGET_TRADE_NOTIONAL=200    # Target USD per trade
STRATEGY_MIN_RISK_REWARD=1.5          # Minimum risk/reward ratio
STRATEGY_SUPPORT_PERCENTILE=0.15      # Support level quantile (tighter stops)
STRATEGY_RESISTANCE_PERCENTILE=0.85   # Resistance level quantile
STRATEGY_MIN_SAMPLES=60               # Minimum price samples (reduced for 60s cadence)
STRATEGY_COOLDOWN_HIGH_MS=45000       # Cooldown after trade on high cadence (45s, prevents flip-flop)
STRATEGY_COOLDOWN_MEDIUM_MS=240000    # Cooldown after trade on medium cadence (240s)
STRATEGY_STALE_THRESHOLD_MS=15000     # Market quote staleness tolerance (15s, handles queue delays)

# Multi-Timeframe Analysis (NEW)
STRATEGY_ENABLE_MULTIFRAME=true        # Enable multi-timeframe indicators
STRATEGY_PRIMARY_TIMEFRAME=3min        # Primary decision timeframe
STRATEGY_CONFIRMATION_TIMEFRAME=4hour  # Trend confirmation timeframe

# Indicator Configuration (NEW)
INDICATORS_CACHE_TTL_MS=60000          # Indicator cache lifetime (1 minute)
HYPERLIQUID_REST_RATE_LIMIT_MS=500    # Rate limit for REST API calls

# Live Trading (Optional - Paper trading by default)
HYPERLIQUID_ENABLE_EXECUTION=false    # Set to true for live orders
HYPERLIQUID_PRIVATE_KEY=...           # Required if ENABLE_EXECUTION=true
HYPERLIQUID_WALLET_ADDRESS=...        # Required if ENABLE_EXECUTION=true
```

### 3. Setup Convex

```bash
# Authenticate (one-time)
pnpm convex login

# Deploy schema and functions
pnpm convex:codegen
pnpm convex:deploy
```

### 4. Initialize Paper Portfolio (Optional)

```bash
pnpm reset:paper --balance 1000  # Default balance: 1000 USDC
```

---

## Credentials & Configuration

### OpenAI API Key

**How to get:**
1. Sign up at [platform.openai.com](https://platform.openai.com)
2. Navigate to **API Keys** section
3. Create a new secret key
4. Copy the key (starts with `sk-`)

**Required for:**
- Trading agent decision-making
- Analysis agent performance reviews
- All OpenAI Agents SDK functionality

### Convex Credentials

**How to get:**
1. Sign up at [convex.dev](https://convex.dev)
2. Create a new project
3. Copy the **Dashboard URL** (`https://<project>.convex.cloud`)
4. Copy the **Deployment ID** from dashboard settings

**Required for:**
- Database persistence
- Real-time reactive queries
- Cron job scheduling
- UI dashboard data

**Environment Variables:**
- `CONVEX_URL` - Your project URL
- `CONVEX_DEPLOYMENT` - Format: `prod:<deployment-id>`
- `CONVEX_DEPLOY_KEY` - Optional, for CLI operations

### Hyperliquid Credentials (Optional - Live Trading Only)

**How to get:**
1. Set up a Hyperliquid wallet
2. Export your private key (keep secure!)
3. Copy your wallet address

**Required only if:**
- `HYPERLIQUID_ENABLE_EXECUTION=true`
- **⚠️ WARNING:** Only enable after thorough paper trading verification!

**Environment Variables:**
- `HYPERLIQUID_PRIVATE_KEY` - Wallet private key
- `HYPERLIQUID_WALLET_ADDRESS` - Wallet address

---

## Starting the System

### Start the Trading Bot

```bash
# Development mode (paper trading)
pnpm dev:bot

# Or directly
pnpm exec tsx bot-core/main.ts
```

**Expected output:**
```
Warming up market data feed for 3000ms before first decision...
Live runner started for BTC, ETH, SOL, BNB, SUI, LINK, ZEC, HYPE
High cadence: 1000ms | Medium cadence: 300000ms
Live execution DISABLED - paper trading only
```

### Start the UI Dashboard

```bash
# Development mode
pnpm dev:ui

# Or build and preview
pnpm build:ui
pnpm preview:ui
```

The dashboard will be available at `http://localhost:5173` (or configured port).

### Run Both Together

```bash
# Terminal 1: Bot
pnpm dev:bot

# Terminal 2: UI
pnpm dev:ui
```

---

## Agents Overview

The system uses multiple specialized agents orchestrated together:

### 1. Trading Agent (`bot-core/trading-agent.ts`)

**Purpose:** Primary decision-making agent for individual coin trading decisions.

**Model:** GPT-4.1

**Tools:**
- `get_market_info` - Fetch latest market quote (bid/ask/last)
- `compute_signal` - Generate deterministic BUY/SELL/HOLD signal with risk/reward
- `execute_trade` - Execute paper trade with risk validation

**Configuration:**
- Max turns: 5 per decision
- Deterministic prompt enforcing snapshot → filters → execution flow
- Risk/reward gating built into prompts

**Usage:**
Called automatically by `live-runner.ts` on high/medium cadence ticks.

### 2. Analysis Agent (`bot-core/agents/analysis-agent.ts`)

**Purpose:** Performance analysis and strategy parameter optimization.

**Model:** GPT-4.1

**Tools:**
- `get_performance_summary` - Overall metrics across all pairs (win rates, R:R, stop/target hits)
- `get_coin_performance` - Detailed per-coin metrics with current adaptive parameters
- `apply_strategy_adjustment` - Modify strategy parameters per coin

**Safety Guardrails:**
- Requires ≥10 trades before adjustments
- Only applies when confidence is HIGH
- Only applies when expected improvement > 10%
- All changes logged to `strategyParams` table

**Usage:**
```bash
# Manual deep analysis
pnpm exec tsx scripts/run-analysis-agent.ts
```

**Automated Integration:**
- Live runner automatically updates adaptive parameters after medium cadence trades
- Cron job logs analysis reports every 6 hours

### 3. Orchestrator Agent (`bot-core/agents/orchestrator.ts`)

**Purpose:** Coordinates multiple specialized agents for parallel workflow.

**Model:** GPT-4.1

**Sub-Agents:**
- `marketAnalysisAgent` - Market data analysis and signal generation
- `riskAnalysisAgent` - Risk assessment and position sizing
- Trade execution coordinated by orchestrator

**Tools:**
- `analyze_market` - Delegate to market analysis agent
- `assess_risk` - Delegate to risk analysis agent
- `execute_trade` - Execute trades with multi-agent consensus

**Usage:**
Enabled via `runParallelDecisionLoop()` in `live-runner.ts` (configurable).

### 4. Parallel Workflow (`bot-core/agents/parallel-workflow.ts`)

**Purpose:** Wrapper for orchestrator-based decision making with fallback.

**Features:**
- Falls back to single trading agent if orchestrator fails
- Extracts tool calls from nested agent outputs
- Maintains compatibility with existing runner infrastructure

**Configuration:**
Controlled by `useParallelWorkflow` flag in `live-runner.ts`.

---

## Bot-Core Structure

```
bot-core/
├── agents/                    # Agent definitions
│   ├── analysis-agent.ts     # Performance analysis agent
│   ├── orchestrator.ts       # Multi-agent orchestrator
│   └── parallel-workflow.ts  # Parallel workflow wrapper
├── analysis/                 # Performance analysis
│   ├── adaptive-strategy.ts # Adaptive parameter management
│   └── performance-analyzer.ts
├── execution/                # Trade execution
│   ├── executor.ts           # Paper trade executor
│   ├── hyperliquid-client.ts # Live trading client
│   └── stop-loss-monitor.ts  # Stop-loss automation
├── lib/                      # Shared utilities
│   ├── config.ts             # Configuration loading
│   ├── convex-client.ts     # Convex client singleton
│   ├── tickers.ts            # Ticker registry
│   └── types.ts              # TypeScript types
├── market-data/              # Market data service
│   ├── client.ts             # WebSocket client
│   ├── index.ts              # Public API
│   └── state.ts              # Price history state
├── strategy/                 # Strategy logic
│   └── tools.ts              # Deterministic filters
├── trading-agent.ts          # Main trading agent
├── live-runner.ts            # Live trading loop
└── main.ts                   # Entry point
```

### Key Files

**`bot-core/main.ts`** - Entry point for the bot
- Initializes ticker registry
- Starts market data service
- Creates live runner with configured cadences

**`bot-core/live-runner.ts`** - Core trading loop
- Manages high (1s) and medium (5min) cadences
- Handles backpressure throttling
- Coordinates decision loops
- Updates adaptive parameters after medium cadence trades

**`bot-core/strategy/tools.ts`** - Deterministic filters
- Momentum windows (20s/90s)
- Volatility calculations
- Support/resistance quantiles
- Risk/reward ratios
- Dynamic lot sizing based on USD notional

**`bot-core/execution/executor.ts`** - Execution engine
- Paper trade simulation
- Risk validation (unit caps, open-risk ceiling)
- FIFO lot accounting
- Portfolio state management
- Convex mutation handling

---

## Convex Backend

### Schema (`convex/schema.ts`)

**Tables:**
- `trades` - Append-only trade log with rationale, filters, P&L
- `agentRuns` - Agent execution traces and tool calls
- `cadenceSummaries` - Per-cadence decision/hold counts
- `botState` - Latest portfolio snapshot (balance, equity, positions)
- `analysisReports` - Performance metrics and commentary
- `tickers` - Ticker registry (symbol, active status, listing)
- `strategyParams` - Adaptive strategy parameters per coin

### Functions Structure

```
convex/
├── agents/                   # Agent run logging
│   ├── logAgentRun.ts        # Log agent execution
│   └── getAgentRuns.ts       # Query agent runs
├── analytics/                # Performance analytics
│   ├── getTradeMetrics.ts    # Trade metrics query
│   └── getStopTargetMetrics.ts # Stop/target hit rates
├── botState/                 # Portfolio state
│   ├── getLatest.ts         # Get latest state
│   ├── getStateHistory.ts   # Historical snapshots
│   └── upsert.ts            # Update state
├── cadence/                  # Cadence monitoring
│   ├── getCadenceDashboard.ts # Dashboard metrics
│   ├── getRecentSummaries.ts  # Raw cadence rows
│   └── logSummary.ts        # Log cadence summary
├── cron/                     # Scheduled jobs
│   ├── logCadenceSnapshot.ts # Log cadence metrics
│   ├── logMediumDryRun.ts    # Deterministic HOLD runs
│   ├── runDailyAnalysis.ts   # Daily metrics aggregation
│   └── runStrategyAnalysis.ts # Strategy analysis logging
├── dashboard/                # Dashboard queries
│   ├── getAccountValueHistory.ts # Account value chart data
│   ├── getBotConfig.ts       # Bot configuration
│   ├── getPerformanceMetrics.ts # Performance KPIs
│   └── getTradeList.ts       # Paginated trade list
├── market/                   # Market data
│   ├── getHistoricalPerformance.ts # Historical performance
│   ├── getLivePrices.ts      # Live price feed
│   └── analyzeMarketContext.ts # Market context analysis
├── metrics/                  # Metrics computation
│   └── computeMetrics.ts     # Aggregate metrics
├── strategyParams/           # Adaptive parameters
│   ├── getLatestParams.ts    # Get params for coin
│   └── upsertParams.ts       # Update params
├── tickers/                   # Ticker management
│   ├── listTickers.ts        # List all tickers
│   ├── updateTickerState.ts  # Activate/deactivate
│   └── upsertTicker.ts       # Upsert ticker
└── trades/                    # Trade logging
    ├── logTrade.ts           # Log trade (mutation)
    └── getRecentTrades.ts     # Query recent trades
```

### Function Types

**Queries** (`query`) - Read-only, reactive, callable from UI
- `getLatest`, `getRecentTrades`, `getTradeMetrics`, etc.

**Mutations** (`mutation`) - Database writes, awaitable
- `logTrade`, `upsertState`, `upsertParams`, etc.

**Actions** (`action`) - External API calls, can call queries/mutations
- Requires `"use node"` directive for Node.js runtime
- Used for OpenAI API calls, external webhooks

**Internal Mutations/Actions** (`internalMutation`, `internalAction`)
- Only callable from other Convex functions
- Used for cron jobs and internal workflows

### Calling Convex Functions

**From bot-core (Node.js):**
```typescript
import { api } from "../convex/_generated/api";
import { getConvexClient } from "./lib/convex-client";

const convex = getConvexClient();
const trades = await convex.query(api.trades.getRecentTrades.getRecentTrades, { limit: 100 });
await convex.mutation(api.trades.logTrade.logTrade, { trade: {...} });
```

**From UI (React):**
```typescript
import { useQuery } from "convex/react";
import { api } from "@/lib/convex";

const trades = useQuery(api.trades.getRecentTrades.getRecentTrades, { limit: 100 });
```

**Never use string paths - always use generated API references!**

---

## UI Dashboard

### Structure

```
ui/src/
├── components/
│   ├── charts/
│   │   └── AccountValueChart.tsx    # Account value over time
│   ├── common/
│   │   ├── ErrorBanner.tsx
│   │   ├── LoadingSpinner.tsx
│   │   └── StatusIndicator.tsx
│   ├── dashboard/
│   │   ├── MetricCard.tsx           # Metric display cards
│   │   ├── PairPerformance.tsx      # Per-pair metrics table
│   │   ├── PositionCard.tsx         # Position display
│   │   ├── TickerBar.tsx            # Live price ticker
│   │   ├── TopTradesCard.tsx
│   │   ├── TradeDiagnostics.tsx     # Trade diagnostics
│   │   └── TradeTable.tsx           # Trade list table
│   ├── layout/
│   │   ├── Container.tsx            # Page container
│   │   └── Header.tsx               # App header with navigation
│   └── ui/                          # UI primitives
│       ├── Badge.tsx
│       ├── Button.tsx
│       ├── Card.tsx
│       └── ...
├── hooks/                           # React hooks
│   ├── useCadenceDashboard.ts       # Cadence metrics
│   ├── useMetrics.ts                # Performance metrics
│   ├── usePositions.ts              # Position data
│   ├── useStopTargetMetrics.ts      # Stop/target metrics
│   └── useTrades.ts                 # Trade list
├── pages/                           # Page components
│   ├── LiveDashboard.tsx            # Main dashboard
│   ├── TradesPage.tsx               # Trade history
│   ├── MarketsPage.tsx             # Market overview
│   ├── StrategyPage.tsx            # Strategy config
│   └── ConfigPage.tsx              # Bot configuration
├── providers/
│   └── ConvexProvider.tsx           # Convex client provider
└── lib/
    └── convex.ts                    # Convex API exports
```

### Features

**Real-Time Updates:**
- 100% reactive using `useQuery` from `convex/react`
- Zero polling (`setInterval`/`setTimeout` removed)
- Automatic re-renders on data changes

**Pages:**
- **LIVE** - Main dashboard with account value, metrics, positions
- **TRADES** - Trade history with filters and pagination
- **MARKETS** - Market overview with pair performance
- **STRATEGY** - Base config + per-coin adaptive parameters
- **CONFIG** - Bot configuration viewer

**Design:**
- Alpha Arena-inspired compact layout
- 57% vertical space reduction (integrated navigation)
- Gradient fills on charts
- Modern color palette
- Responsive grid layouts

### Running the UI

```bash
# Development
pnpm dev:ui

# Build
pnpm build:ui

# Preview production build
pnpm preview:ui
```

---

## Cron Jobs

### Schedule (`convex/crons.ts`)

| Cron Job | Schedule | Purpose | Handler |
|----------|----------|---------|---------|
| `dailyAnalysis` | Daily (midnight UTC) | Comprehensive daily metrics | `runDailyAnalysis` |
| `cadenceSnapshot` | Every 15 min | Cadence decision/hold snapshots | `logCadenceSnapshot` |
| `mediumCadenceDryRun` | Every 15 min | Deterministic HOLD runs | `logMediumCadenceDryRun` |
| `strategyAnalysis` | Every 6 hours | Strategy analysis logging | `runStrategyAnalysis` |

### Details

**1. dailyAnalysis** (`convex/cron/runDailyAnalysis.ts`)
- **Type:** `internalMutation`
- **Runs:** Once daily at midnight UTC
- **Purpose:** Aggregate comprehensive daily metrics
- **Output:** Writes to `analysisReports` table
- **Data Source:** All trades from last 24 hours

**2. cadenceSnapshot** (`convex/cron/logCadenceSnapshot.ts`)
- **Type:** `internalMutation`
- **Runs:** Every 15 minutes
- **Purpose:** Log cadence decision/hold counts
- **Output:** Writes to `cadenceSummaries` table
- **Data Source:** Live runner diagnostics

**3. mediumCadenceDryRun** (`convex/cron/logMediumDryRun.ts`)
- **Type:** `internalMutation`
- **Runs:** Every 15 minutes
- **Purpose:** Generate deterministic HOLD runs for dashboard stability
- **Output:** Writes to `agentRuns` table
- **Note:** Test data generation only

**4. strategyAnalysis** (`convex/cron/runStrategyAnalysis.ts`)
- **Type:** `internalAction` (with `"use node"`)
- **Runs:** Every 6 hours
- **Purpose:** Log strategy analysis metrics
- **Output:** Writes to `analysisReports` table
- **Note:** Logs metrics only, does not invoke analysis agent (manual script available)

### Modifying Cron Schedule

Edit `convex/crons.ts`:

```typescript
import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";

const crons = cronJobs();

crons.daily("dailyAnalysis", { hourUTC: 0, minuteUTC: 0 }, internal.cron.runDailyAnalysis.runDailyAnalysis);
crons.interval("cadenceSnapshot", { seconds: 900 }, internal.cron.logCadenceSnapshot.logCadenceSnapshot);
// ... etc
```

Then redeploy:
```bash
pnpm convex:deploy
```

---

## Self-Improvement System

### Overview

The system automatically adapts strategy parameters based on performance, with manual deep analysis available.

### Adaptive Strategy Module

**Location:** `bot-core/analysis/adaptive-strategy.ts`

**Functions:**
- `getAdaptiveParameters(coin)` - Fetch stored adaptive params
- `storeAdaptiveParameters(coin, params, perf)` - Update params
- `detectRegime(coin)` - Analyze market conditions (trending/ranging/high-vol/low-vol)

**Storage:** Convex `strategyParams` table

### Automated Updates

**When:** After every medium cadence trade (every 5 minutes)

**How:**
1. Live runner detects medium cadence trade completion
2. Fetches current adaptive params via `getAdaptiveParameters(coin)`
3. Detects current market regime via `detectRegime(coin)`
4. Stores updated params via `storeAdaptiveParameters(coin, params, perf)`

**Integration:** Trading agent automatically uses adaptive params in every `computeStrategySnapshot()` call

### Manual Deep Analysis

**Script:** `scripts/run-analysis-agent.ts`

**Usage:**
```bash
pnpm exec tsx scripts/run-analysis-agent.ts
```

**What it does:**
1. Analyzes performance across all 8 pairs
2. Reviews win rates, stop/target hit rates, R:R ratios
3. Detects market regimes
4. Recommends parameter adjustments
5. Applies changes when:
   - ≥10 trades exist
   - Confidence is HIGH
   - Expected improvement > 10%

**Tools Available:**
- `get_performance_summary` - Overall metrics
- `get_coin_performance` - Per-coin detailed metrics
- `apply_strategy_adjustment` - Modify parameters

### Adaptive Parameters

**Per-Coin Parameters:**
- `minRiskReward` - Minimum risk/reward ratio
- `volatilityFloor` - Minimum volatility threshold
- `supportPercentile` - Support level quantile (0-0.5)
- `resistancePercentile` - Resistance level quantile (0.5-1)
- `momentumShortThreshold` - Short momentum threshold
- `momentumLongThreshold` - Long momentum threshold

**Base Configuration:**
- Defined in `bot-core/lib/config.ts`
- Overridden by adaptive params when available
- Fallback to base config if no adaptive params exist

### Viewing Adaptive Parameters

**UI:** Navigate to **STRATEGY** tab
- Shows base configuration
- Shows per-coin adaptive parameters
- Displays last update timestamp

**Convex Query:**
```typescript
const params = await convex.query(api.strategyParams.getLatestParams.getLatestParams, { coin: "BTC" });
```

---

## Tools & Functions

### Trading Agent Tools

**1. get_market_info**
- **Purpose:** Fetch latest market quote
- **Input:** `coin` (string)
- **Output:** `{ coin, bid, ask, last, timestamp }`

**2. compute_signal**
- **Purpose:** Generate deterministic BUY/SELL/HOLD signal
- **Input:** `coin` (string)
- **Output:** `StrategySnapshot` with signal, momentum, volatility, risk/reward

**3. execute_trade**
- **Purpose:** Execute paper trade with validation
- **Input:** `coin`, `side`, `size`, `rationale`
- **Output:** `{ success, tradeId, fillPrice, ... }`

### Analysis Agent Tools

**1. get_performance_summary**
- **Purpose:** Overall metrics across all pairs
- **Output:** Win rates, stop/target hits, realized R:R

**2. get_coin_performance**
- **Purpose:** Detailed per-coin metrics
- **Input:** `coin` (string)
- **Output:** Performance metrics + current adaptive params

**3. apply_strategy_adjustment**
- **Purpose:** Modify strategy parameters
- **Input:** `coin`, `adjustments` (object)
- **Output:** Confirmation with updated params

### Convex Functions

**Queries (Read-Only):**
- `botState.getLatest` - Latest portfolio state
- `trades.getRecentTrades` - Paginated trade list
- `analytics.getTradeMetrics` - Trade metrics
- `analytics.getStopTargetMetrics` - Stop/target hit rates
- `dashboard.getBotConfig` - Bot configuration
- `dashboard.getAccountValueHistory` - Chart data
- `strategyParams.getLatestParams` - Adaptive parameters

**Mutations (Writes):**
- `trades.logTrade` - Log trade (awaited, critical)
- `botState.upsert` - Update state (fire-and-forget)
- `strategyParams.upsertParams` - Update adaptive params
- `agents.logAgentRun` - Log agent execution

**Actions (External APIs):**
- `market.analyzeMarketContext` - Market analysis
- `cron.runStrategyAnalysis` - Strategy analysis (cron)

---

## Development Scripts

### Core Scripts

```bash
# Start bot (paper trading)
pnpm dev:bot

# Start UI dashboard
pnpm dev:ui

# Build UI
pnpm build:ui

# Run tests
pnpm test

# Lint code
pnpm lint

# Format code
pnpm format
```

### Convex Scripts

```bash
# Generate Convex types
pnpm convex:codegen

# Deploy Convex functions
pnpm convex:deploy

# Run both (codegen + deploy)
pnpm convex:codegen && pnpm convex:deploy
```

### Utility Scripts

```bash
# Reset paper portfolio
pnpm reset:paper [--balance <usd>] [--chunk <size>]

# Summarize trades
pnpm summary:trades

# Show agent runs
pnpm logs:agent-runs

# Run analysis agent manually
pnpm exec tsx scripts/run-analysis-agent.ts

# Test strategy
pnpm exec tsx scripts/test-strategy.ts

# Analyze trade performance
pnpm exec tsx scripts/analyze-trade-performance.ts

# Analyze stop/target hits
pnpm exec tsx scripts/analyze-stop-target-hits.ts
```

### Available Scripts (`scripts/`)

- `run-analysis-agent.ts` - Manual analysis agent invocation
- `reset-paper-state.ts` - Reset paper portfolio
- `summarize-trades.ts` - Trade summary report
- `show-agent-runs.ts` - View agent execution logs
- `test-strategy.ts` - Test strategy filters
- `analyze-trade-performance.ts` - Performance analysis
- `analyze-stop-target-hits.ts` - Stop/target analysis
- `comprehensive-verification.ts` - System verification

---

## Testing

### Run Tests

```bash
# Run all tests
pnpm test

# Run with coverage
pnpm test --coverage

# Run specific test file
pnpm test executor.test.ts

# Watch mode
pnpm test --watch
```

### Test Files

- `bot-core/__tests__/executor.test.ts` - Execution engine tests
- `bot-core/__tests__/strategy-tools.test.ts` - Strategy filter tests
- `bot-core/__tests__/live-runner.test.ts` - Runner cadence tests
- `bot-core/__tests__/backpressure.test.ts` - Backpressure handling
- `bot-core/__tests__/market-data.client.test.ts` - Market data tests
- `bot-core/__tests__/adaptive-strategy.test.ts` - Adaptive strategy tests

### Type Checking

```bash
# Check TypeScript types
pnpm exec tsc --noEmit
```

---

## Documentation References

### Primary Documentation

- **AGENTS.md** - Complete agent system architecture, environment variables, development notes
- **.codex/rules/index.md** - Rules index with links to all conventions

### Conventions Documentation

- **.codex/rules/agent-sdk-conventions.md** - OpenAI Agents SDK best practices
- **.codex/rules/convex-conventions.md** - Convex usage patterns, mutations vs actions
- **.codex/rules/ui-ux-conventions.md** - UI/UX design standards (Alpha Arena style)
- **.codex/rules/project-structure.md** - Directory layout and naming
- **.codex/rules/context-management.md** - Conversation history management
- **.codex/rules/tool-registration.md** - Tool creation guidelines

### Key Concepts

**Agent SDK:**
- Agent definitions with GPT-4.1
- Tool registration with Zod schemas
- Runner with turn limits
- Prompt engineering best practices

**Convex:**
- Schema definitions with validators
- Queries vs mutations vs actions
- Internal functions for cron jobs
- Node.js runtime with `"use node"`

**UI/UX:**
- Reactive subscriptions with `useQuery`
- Alpha Arena-inspired compact layout
- No polling, 100% Convex subscriptions
- Responsive grid layouts

---

## Troubleshooting

### Bot Won't Start

1. **Check credentials:**
   ```bash
   echo $OPENAI_API_KEY
   echo $CONVEX_URL
   ```

2. **Verify Convex deployment:**
   ```bash
   pnpm convex:codegen
   pnpm convex:deploy
   ```

3. **Check market data connection:**
   - Verify `HYPERLIQUID_WS_URL` is correct
   - Check network connectivity

### UI Not Updating

1. **Verify Convex connection:**
   - Check browser console for errors
   - Verify `CONVEX_URL` in `.env.local`

2. **Check reactive queries:**
   - Ensure using `useQuery` (not polling)
   - Verify loading states handled correctly

### No Trades Executing

1. **Check strategy filters:**
   - Verify `STRATEGY_MIN_RISK_REWARD` threshold
   - Check volatility floor (`STRATEGY_VOLATILITY_FLOOR`)
   - Review minimum samples (`STRATEGY_MIN_SAMPLES`)

2. **Check risk limits:**
   - Verify `RISK_MAX_OPEN_RISK_FRACTION`
   - Check unit caps (`RISK_MAX_UNITS_BY_SYMBOL`)
   - Review minimum trade notional (`STRATEGY_MIN_TRADE_NOTIONAL`)

3. **Check logs:**
   ```bash
   pnpm summary:trades
   pnpm logs:agent-runs
   ```

### Adaptive Parameters Not Updating

1. **Verify integration:**
   - Check `bot-core/live-runner.ts` medium cadence handler
   - Verify `adaptiveStrategy` module imported

2. **Check Convex:**
   ```typescript
   const params = await convex.query(api.strategyParams.getLatestParams.getLatestParams, { coin: "BTC" });
   ```

3. **Manual trigger:**
   ```bash
   pnpm exec tsx scripts/run-analysis-agent.ts
   ```

---

## Contributing

### Code Style

- Follow TypeScript best practices
- Use Biome for formatting (`pnpm format`)
- Run linter before committing (`pnpm lint`)
- Write tests for new features

### Conventions

- Review `.codex/rules/*` before making changes
- Follow AGENTS.md for agent development
- Adhere to Convex conventions for backend
- Use UI/UX conventions for frontend

### Testing

- Write unit tests for new features
- Run full test suite before PR
- Verify TypeScript compilation

---

## License

[Add your license here]

---

## Support

For issues, questions, or contributions:
- Open an issue on GitHub
- Review documentation in `AGENTS.md` and `.codex/rules/*`
- Check existing scripts in `scripts/` directory

---

**Last Updated:** [Current Date]
**Version:** 0.1.0
