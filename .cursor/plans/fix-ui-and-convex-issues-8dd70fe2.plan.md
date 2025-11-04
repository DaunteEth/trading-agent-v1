<!-- 8dd70fe2-e06c-4a5c-989c-2ce484c93057 caeb52f7-8346-42e9-af49-5a5a0a2777c7 -->
# Complete UI Enhancement & Configuration Verification

## 1. Verify Configuration Value Consistency (CRITICAL)

**Audit ALL config values** across codebase for mismatches:

**Files to check**:

- `.env.local` → defaults
- `bot-core/lib/config.ts` → parsed values (lines 50-156)
- `AGENTS.md` → documented defaults (lines 82-92)
- `convex/chat/sendMessage.ts` → agent instructions (lines 51-80)
- `bot-core/strategy/tools.ts` → actual logic usage
- `convex/dashboard/getBotConfig.ts` → UI display values

**Known Mismatches** (from AGENTS.md vs agent instructions):

1. `minRiskReward`: AGENTS.md says **2.0**, agent says **1.5** ❌
2. `supportPercentile`: AGENTS.md says **0.20**, agent says **0.15** ❌
3. `resistancePercentile`: AGENTS.md says **0.80**, agent says **0.85** ❌

**Action**: Update `convex/chat/sendMessage.ts` to dynamically fetch from `getBotConfig` instead of hardcoded values

## 2. Fix TickerBar Decimal Display

**Issue**: Inconsistent decimals - some show `.00`, some don't. Need: Always 2 decimals unless >= 100,000

**File**: `ui/src/components/dashboard/TickerBar.tsx` (line 36-38)

**Current**:

```tsx
${item.lastPrice > 0
  ? item.lastPrice.toFixed(item.lastPrice > 1000 ? 0 : 2)
  : '-'}
```

**Fixed**:

```tsx
${item.lastPrice > 0
  ? item.lastPrice >= 100000 
    ? item.lastPrice.toLocaleString('en-US', { maximumFractionDigits: 0, minimumFractionDigits: 0 })
    : item.lastPrice.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  : '-.--'}
```

**Also add**: Equidistant spacing by changing `gap-3` to `justify-between px-4`

## 3. Move TickerBar to Layout Component

**Goal**: TickerBar always visible (like Header), persists across page switches

**Steps**:

1. Move `<TickerBar />` from `LiveDashboard.tsx` to `AppLayout.tsx` (between Header and children)
2. Remove TickerBar import from LiveDashboard
3. TickerBar becomes layout-level component

**Result**: Visible on ALL pages (LIVE, TRADES, MARKETS, STRATEGY)

## 4. Create AppLayout with Persistent Sidebar

**Create**: `ui/src/components/layout/AppLayout.tsx`

**Structure**:

```tsx
export function AppLayout({ children }: { children: ReactNode }) {
  const [isSidebarOpen, setIsSidebarOpen] = useState(() => 
    localStorage.getItem('sidebarOpen') === 'true'
  );
  
  const toggleSidebar = () => {
    setIsSidebarOpen(prev => {
      const newState = !prev;
      localStorage.setItem('sidebarOpen', String(newState));
      return newState;
    });
  };

  return (
    <div className="flex h-screen overflow-hidden">
      <div className="flex-1 flex flex-col min-w-0">
        <Header sidebarOpen={isSidebarOpen} onToggleSidebar={toggleSidebar} />
        <TickerBar />
        <main className="flex-1 overflow-y-auto">
          {children}
        </main>
      </div>
      <ChatSidebar isOpen={isSidebarOpen} onToggle={toggleSidebar} />
    </div>
  );
}
```

**Key**: Sidebar outside `AnimatePresence`, survives page transitions

## 5. Create ChatSidebar Component

**Create**: `ui/src/components/chat/ChatSidebar.tsx`

**Features**:

- Width: `400px` when open, `0px` when closed
- Transition: `transition-all duration-300 ease-in-out`
- Sections:
  - **Header**: Title + session dropdown + New Chat button + collapse button
  - **Messages**: Reuse ChatPanel message rendering logic
  - **Input**: Fixed at bottom with textarea
- **Session History**: Dropdown showing last 5 sessions with previews
- **Props**: `isOpen: boolean`, `onToggle: () => void`

**Merge logic from**: `ChatButton.tsx` (animations) + `ChatPanel.tsx` (messages/input)

## 6. Update Header with Sidebar Toggle

**File**: `ui/src/components/layout/Header.tsx`

**Add**: Chat toggle button before status indicator

```tsx
<Button
  variant="ghost"
  size="xs"
  onClick={onToggleSidebar}
  className="h-6 px-2"
  aria-label={sidebarOpen ? "Close chat" : "Open chat"}
>
  {sidebarOpen ? (
    <svg className="h-4 w-4" /* X icon */ />
  ) : (
    <svg className="h-4 w-4" /* Chat bubble icon */ />
  )}
</Button>
```

**Props to add**: `sidebarOpen: boolean`, `onToggleSidebar: () => void`

## 7. Create Session History Query

**Create**: `convex/chat/getSessions.ts`

```typescript
import { query } from "../_generated/server";
import { v } from "convex/values";

export const getSessions = query({
  args: { limit: v.optional(v.number()) },
  handler: async (ctx, args) => {
    const limit = args.limit ?? 10;
    
    // Get all messages, group by sessionId
    const messages = await ctx.db
      .query("chatMessages")
      .withIndex("by_ts")
      .order("desc")
      .take(200);
    
    const sessionMap = new Map<string, { lastTs: number, preview: string, messageCount: number }>();
    
    for (const msg of messages) {
      if (!msg.sessionId) continue;
      
      if (!sessionMap.has(msg.sessionId)) {
        sessionMap.set(msg.sessionId, {
          lastTs: msg.ts,
          preview: msg.role === 'user' ? msg.content.substring(0, 50) : `AI: ${msg.content.substring(0, 40)}`,
          messageCount: 1
        });
      } else {
        const session = sessionMap.get(msg.sessionId)!;
        session.messageCount++;
      }
    }
    
    return Array.from(sessionMap.entries())
      .map(([sessionId, data]) => ({
        sessionId,
        lastTs: data.lastTs,
        preview: data.preview,
        messageCount: data.messageCount
      }))
      .sort((a, b) => b.lastTs - a.lastTs)
      .slice(0, limit);
  }
});
```

## 8. Optimize Agent Instructions & Fix Config Values

**File**: `convex/chat/sendMessage.ts` (lines 48-80)

**Critical**: Use dynamic values from `getBotConfig` query instead of hardcoded

**Optimized**:

```typescript
const strategyChatAgent = new Agent({
  name: "StrategyChatAgent",
  model: "gpt-4.1",
  instructions: `Expert trading strategy advisor for Hyperliquid paper trading bot.

ACTIVE PAIRS: BTC, ETH, SOL, BNB, SUI, LINK, ZEC, HYPE

CORE FUNCTIONS:
- Explain strategy config & performance metrics
- Diagnose trade blocks (volatility/momentum/risk gates)
- Recommend & apply parameter adjustments

CURRENT CONFIG (from system):
- Volatility Floor: ${baseConfig?.strategy.volatilityFloor ?? 0.0003} (range: 0.0001-0.001)
- Min Risk/Reward: ${baseConfig?.strategy.minRiskReward ?? 2.0} (range: 1.2-3.0)
- Support %ile: ${baseConfig?.strategy.supportPercentile ?? 0.20} (range: 0.05-0.35)
- Resistance %ile: ${baseConfig?.strategy.resistancePercentile ?? 0.80} (range: 0.65-0.95)
- Min Notional: $${baseConfig?.strategy.minTradeNotional ?? 50}
- Max Open Risk: ${(baseConfig?.risk.maxOpenRiskFraction ?? 0.35) * 100}% of equity

RULES:
- Max 20% change per adjustment
- Show before/after values
- Explain risk implications
- Apply only on user confirmation

FORMAT: Concise bullets, markdown tables, code blocks for technical details.`,
  tools: [/* ... */]
});
```

**Fetch `baseConfig`** before creating agent (line 89-92)

## 9. Fix LiveDashboard Header Spacing

**File**: `ui/src/pages/LiveDashboard.tsx` (~line 30)

**Current**: Too much gap

**Fix**:

```tsx
<div className="flex items-center justify-between gap-6">
  <div>
    <h1 className="text-2xl font-bold mb-1">Total Account Value</h1>
    {/* ... */}
  </div>
  <BotControl />
</div>
```

Remove `flex-1`, change `gap-4` → `gap-6`

## 10. Fix PairPerformance Table Overflow

**File**: `ui/src/components/dashboard/PairPerformance.tsx`

**Wrap table**:

```tsx
<div className="overflow-x-auto -mx-2">
  <table className="w-full min-w-[500px] text-xs">
    {/* existing table content */}
  </table>
</div>
```

**Cell padding**: `py-0.5 px-1` for ultra-compact

## 11. Add Pagination to TradesPage

**File**: `ui/src/pages/TradesPage.tsx`

**Replace**: `useQuery` with `usePaginatedQuery`

```tsx
import { usePaginatedQuery } from 'convex/react';

const { results, status, loadMore } = usePaginatedQuery(
  api.trades.getRecentTrades,
  {},
  { initialNumItems: 50 }
);

// At bottom of table
{status === "CanLoadMore" && (
  <Button onClick={() => loadMore(25)} variant="outline" size="sm">
    Load More Trades
  </Button>
)}
```

**Backend**: Update `convex/trades/getRecentTrades.ts` to use `paginationOptsValidator`

## 12. Add Pagination to MarketsPage Agent Runs

**File**: `ui/src/pages/MarketsPage.tsx` (Agent Runs table)

**Same pattern**: Use `usePaginatedQuery` with `api.agents.getAgentRuns`

**Backend**: Update `convex/agents/getAgentRuns.ts` to support pagination

## 13. Redesign StrategyPage with Edit CTAs

**File**: `ui/src/pages/StrategyPage.tsx` - Complete redesign

**New Structure**:

```tsx
<Container>
  {/* Quick stats at top */}
  <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
    <DashboardCard title="Volatility Floor" value="0.03%" />
    <DashboardCard title="Min R:R" value="2.0" />
    <DashboardCard title="Min Notional" value="$50" />
    <DashboardCard title="Max Open Risk" value="35%" />
  </div>

  {/* Tabbed interface */}
  <Tabs defaultValue="base">
    <TabsList>
      <TabsTrigger value="base">Base Strategy</TabsTrigger>
      <TabsTrigger value="risk">Risk Limits</TabsTrigger>
      <TabsTrigger value="coins">Per-Coin Adaptive</TabsTrigger>
    </TabsList>
    
    <TabsContent value="base">
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <CardTitle>Strategy Parameters</CardTitle>
            <Button onClick={() => openChatWith("Review current strategy and suggest optimizations")}>
              Ask AI for Analysis
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          <table className="w-full text-sm">
            <thead><tr><th>Parameter</th><th>Value</th><th>Range</th><th>Actions</th></tr></thead>
            <tbody>
              <tr>
                <td>Volatility Floor</td>
                <td className="font-mono">0.0003</td>
                <td className="text-muted-foreground">0.0001 - 0.001</td>
                <td>
                  <Button size="xs" onClick={() => openChatWith("Change volatility floor from 0.0003 to ")}>
                    Modify
                  </Button>
                </td>
              </tr>
              {/* ... more rows ... */}
            </tbody>
          </table>
        </CardContent>
      </Card>
    </TabsContent>
  </Tabs>
</Container>
```

**Edit Flow**:

1. User clicks "Modify" → opens sidebar chat (if closed)
2. Pre-fills input with "Change [param] from [current] to "
3. User fills in new value, AI validates and applies

**Props needed**: `AppLayout` exports `openChatWith(message: string)` via context

## 14. Remove "Active Tickers" from MarketsPage

**File**: `ui/src/pages/MarketsPage.tsx`

**Find and remove**: Card showing "BASE ✗ Watch-only, BNB ✓ Trading" etc.

**Reason**: Redundant with TickerBar (now layout-level component)

## 15. Implementation Order

**Phase 1: Config Verification** (20 min)

1. Audit all config values across codebase
2. Fix agent instruction defaults
3. Make agent fetch config dynamically
4. Update any mismatches in AGENTS.md

**Phase 2: TickerBar Fixes** (15 min)

1. Fix decimal display logic
2. Fix spacing (equidistant)
3. Move to AppLayout (layout component)
4. Remove from LiveDashboard

**Phase 3: Sidebar Transformation** (45 min)

1. Create `AppLayout.tsx` with sidebar state
2. Create `ChatSidebar.tsx` (merge Button + Panel)
3. Create `getSessions` query for history
4. Update Header with toggle button
5. Wire App.tsx integration
6. Delete ChatButton.tsx

**Phase 4: UI Enhancements** (40 min)

1. Fix LiveDashboard header spacing
2. Fix PairPerformance overflow
3. Add pagination to TradesPage
4. Add pagination to MarketsPage
5. Remove "Active Tickers" card

**Phase 5: StrategyPage Redesign** (50 min)

1. Create tabbed layout (Base/Risk/Coins)
2. Add all missing params (momentum thresholds, cadence settings)
3. Add "Modify" buttons for each param
4. Wire chat integration via AppLayout context
5. Display adaptive params per-coin

**Phase 6: Testing** (20 min)

1. Verify sidebar persists across tabs
2. Test chat with correct config values
3. Test pagination on Trades/Markets
4. Test strategy edit flow (modify → chat opens → AI applies)
5. Verify no console errors

## 16. Files Affected

**Created**:

- `ui/src/components/layout/AppLayout.tsx` - Layout with sidebar + TickerBar
- `ui/src/components/chat/ChatSidebar.tsx` - Persistent sidebar
- `convex/chat/getSessions.ts` - Session history query

**Modified** (9 files):

- `ui/src/App.tsx` - Wrap with AppLayout
- `ui/src/components/layout/Header.tsx` - Add toggle button + props
- `ui/src/components/dashboard/TickerBar.tsx` - Fix decimals, spacing
- `ui/src/pages/LiveDashboard.tsx` - Remove TickerBar, fix spacing
- `ui/src/pages/TradesPage.tsx` - Add pagination
- `ui/src/pages/MarketsPage.tsx` - Add pagination, remove Active Tickers card
- `ui/src/pages/StrategyPage.tsx` - Complete redesign with tabs/edit
- `ui/src/components/dashboard/PairPerformance.tsx` - Fix overflow
- `convex/chat/sendMessage.ts` - Optimize instructions, dynamic config

**Backend Modified** (2 files):

- `convex/trades/getRecentTrades.ts` - Add pagination support
- `convex/agents/getAgentRuns.ts` - Add pagination support

**Deleted**:

- `ui/src/components/chat/ChatButton.tsx` - Replaced by AppLayout

**Verified (no changes)**:

- WebSocket config optimal ✓
- Stop/target tracking consistent ✓
- MarkPrice data flow correct ✓

## 17. Verification Checklist

**Sidebar**:

- [ ] Opens/closes smoothly with toggle in header
- [ ] State persists in localStorage
- [ ] Visible on all pages (LIVE/TRADES/MARKETS/STRATEGY)
- [ ] Session dropdown shows last 5 chats
- [ ] Switching sessions loads history correctly
- [ ] Markdown renders (tables, lists, code blocks)

**TickerBar**:

- [ ] Always shows 2 decimals (except >= 100k)
- [ ] Equidistant spacing
- [ ] Visible as layout component on all pages
- [ ] Live prices update in real-time

**Pagination**:

- [ ] TradesPage: 50 initial, "Load More" works
- [ ] MarketsPage: Agent runs paginated
- [ ] No performance issues

**StrategyPage**:

- [ ] All params visible (base + risk + adaptive)
- [ ] Edit buttons open chat with pre-filled message
- [ ] Tabs work (Base/Risk/Coins)
- [ ] Values match actual bot config

**Config Consistency**:

- [ ] minRiskReward = 2.0 everywhere
- [ ] supportPercentile = 0.20 everywhere
- [ ] resistancePercentile = 0.80 everywhere
- [ ] Agent instructions use dynamic values from getBotConfig
- [ ] No hardcoded mismatches remain

**UI Polish**:

- [ ] LiveDashboard header spacing improved
- [ ] PairPerformance table fits on mobile
- [ ] No "Active Tickers" card on Markets
- [ ] No console errors
- [ ] All data sources consistent (WebSocket → marketState → Convex → UI)

### To-dos

- [ ] Create analysis agent with performance review and strategy modification tools
- [ ] Add 6-hour cron job for automated strategy analysis
- [ ] Create Convex query for live price feed
- [ ] Create AppLayout.tsx with persistent sidebar state management
- [ ] Create ChatSidebar.tsx merging ChatButton + ChatPanel functionality
- [ ] Add sidebar toggle button to Header.tsx
- [ ] Integrate AppLayout into App.tsx and remove ChatButton
- [ ] Create getSessions query for session history dropdown
- [ ] Optimize strategy agent instructions to 18 lines
- [ ] Test sidebar persists across page navigation
- [ ] Test all chat features still work (markdown, tools, session switching)