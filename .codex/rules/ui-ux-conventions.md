# UI/UX Design Conventions

These conventions ensure consistent, efficient, and production-quality UI implementation across the trading bot dashboard.

## 1. Layout & Spacing

### Alpha Arena Inspiration
- Minimize vertical spacing for information density
- Horizontal layouts for related metrics
- Compact padding: `py-2` to `py-4`, `px-2` to `px-4`, `gap-2` to `gap-3`
- Use `space-y-3` instead of `space-y-8` for vertical stacking
- Reduce unnecessary whitespace while maintaining readability

### Container Standards
- Max width: `max-w-7xl` for primary content
- Padding: `px-3 sm:px-4` (not `px-4 sm:px-6 lg:px-8`)
- Header height: `h-12` (not `h-16`)
- Chart heights: `400px` for main charts, `300px` for secondary

### Component Sizing
- Buttons: Use `size="xs"` (h-6 px-2) for compact interfaces, `size="sm"` (h-9 px-3) for standard
- Text sizes: `text-xs` (11px), `text-sm` (12px), `text-base` (14px)
- Icons: `h-3 w-3` for compact, `h-4 w-4` for standard
- Badges: `text-[10px]` for minimal display, `text-xs` for standard

## 2. Convex React Integration

### Real-Time Data Fetching
- **Always use `useQuery` from `convex/react`** for reactive data
- **Never use `setInterval`, `setTimeout`, or manual polling**
- **Handle loading states**: `data === undefined` means loading, `data === null` means no data

Example:
```typescript
const trades = useQuery(api.trades.getRecentTrades.getRecentTrades, { limit: 100 });

if (trades === undefined) {
  return <LoadingSpinner />;
}

if (trades === null || trades.trades.length === 0) {
  return <EmptyState />;
}
```

### Provider Setup
- Wrap app with `ConvexClientProvider` in `main.tsx`
- Initialize client in `providers/ConvexProvider.tsx`
- Export API from `lib/convex.ts` for type-safe imports

## 3. Component Patterns

### Card Components
- Remove unnecessary borders/shadows: `className="border-0 shadow-none"`
- Compact headers: `CardHeader className="pb-2"`
- Tight content: `CardContent className="pt-2 pb-4"`

### Metric Display
- Use inline stats instead of separate cards when space is limited
- Color coding: `text-success` for positive, `text-error` for negative
- Precision: 2 decimals for USD, 1 decimal for percentages

### Tables
- Minimal padding: `py-1 px-2` for cells
- Border only on header and between rows: `border-b border-border`
- Font sizes: `text-xs` or `text-sm`
- Use `font-mono` for numeric/code values

## 4. Motion & Animation

### When to Use
- Page transitions: `initial/animate/exit` with short durations (0.2-0.3s)
- Status indicators: Pulsing/blinking for connection status
- Hover states: Subtle scale/opacity transitions

### When NOT to Use
- Avoid motion on metric updates (causes re-render overhead)
- Skip animations on high-frequency components
- No motion for static content

## 5. Responsive Design

### Breakpoints
- Mobile: Default (< 640px)
- Tablet: `sm:` (>= 640px)
- Desktop: `md:` (>= 768px)
- Large: `lg:` (>= 1024px)

### Grid Layouts
- Use CSS Grid for metric cards: `grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4`
- Horizontal scroll for overflow: `overflow-x-auto`
- Stack on mobile, row on desktop

## 6. Color Semantics

### Status Colors
- Success (green): Positive P&L, target hits, high win rates
- Error (red): Negative P&L, stop hits, low win rates
- Warning (yellow): Risk thresholds approaching limits
- Muted (gray): Inactive states, secondary info

### Usage
```typescript
className={pnl >= 0 ? 'text-success' : 'text-error'}
className={stopHitRate > 0.7 ? 'text-error' : 'text-muted-foreground'}
```

## 7. Typography

### Font Families
- Sans-serif: Default for UI text
- Mono: `font-mono` for numeric values, ticker symbols, timestamps

### Hierarchy
- Page titles: `text-2xl font-bold`
- Section titles: `text-base font-medium`
- Labels: `text-xs text-muted-foreground`
- Values: `text-sm` to `text-lg` with `font-semibold` or `font-bold`

## 8. Loading & Empty States

### Loading
- Use `LoadingSpinner` component for full-section loading
- Use `Skeleton` for inline loading (e.g., metric cards)
- Check `data === undefined` for loading state

### Empty States
- Show helpful messages explaining why no data exists
- Suggest next actions (e.g., "Waiting for first trade")
- Use icons sparingly for visual interest

## 9. Error Handling

### Display Patterns
- Use `ErrorBanner` for non-blocking errors
- Inline error text for form validation
- Console warnings for non-critical issues

### Error Recovery
- Provide retry actions when appropriate
- Graceful degradation (show partial data if available)
- Never crash the entire page

## 10. Performance Optimization

### Rendering
- Use `React.memo` for expensive components
- Avoid inline function definitions in render
- Debounce user input for searches/filters

### Data Fetching
- Fetch only what you need (use `sinceTs`, `limit` params)
- Combine related queries when possible
- Use Convex's reactive updates instead of refetching

### Bundle Size
- Import only needed components: `import { Button } from '@/components/ui/Button'`
- Avoid importing entire libraries
- Use code splitting for routes if needed

## 11. Accessibility

### Interactive Elements
- All buttons have descriptive `aria-label` when icon-only
- Keyboard navigation support
- Sufficient color contrast (WCAG AA minimum)

### Semantic HTML
- Use proper heading hierarchy (h1 → h2 → h3)
- Tables for tabular data
- Lists for collections

## 12. Development Workflow

### Before Committing
- Fix all TypeScript errors
- Fix all ESLint warnings
- Test on mobile viewport
- Verify Convex queries return expected data
- Check for console errors/warnings

### Component Creation
- Co-locate styles with components (Tailwind classes)
- Export named functions, not default
- Include TypeScript interfaces for props
- Add JSDoc comments for complex components

## 13. Chat Interface Conventions

### Strategy Chat Assistant UI
- **Positioning**: Floating button in bottom-right corner (`fixed bottom-6 right-6`)
- **Button Style**: 56px rounded-full with gradient, scale animation on hover
- **Panel Overlay**: Full-screen backdrop with centered panel (`max-w-2xl h-[600px]`)
- **Animations**: Framer Motion with slide-in/fade effects (0.2s duration)

### Message Rendering
- **Markdown Support**: Use `react-markdown` with `remark-gfm` for tables/lists
- **User Messages**: Right-aligned, blue background (`bg-primary text-primary-foreground`)
- **Assistant Messages**: Left-aligned, muted background (`bg-muted text-foreground`)
- **Max Width**: 85% of panel width to allow visual flow
- **Typography**: `text-sm` for message content, `text-xs` for metadata

### Message Components
```typescript
// User message
<div className="flex justify-end">
  <div className="max-w-[85%] rounded-lg px-3 py-2 bg-primary text-primary-foreground">
    {content}
  </div>
</div>

// Assistant message with markdown
<div className="flex justify-start">
  <div className="max-w-[85%] rounded-lg px-3 py-2 bg-muted">
    <MessageRenderer content={content} role="assistant" />
  </div>
</div>
```

### Typing Indicators
- Show when `isSending === true`
- Three bouncing dots with staggered delays (0ms, 150ms, 300ms)
- Same styling as assistant messages

### Session Persistence
- Store `sessionId` in `localStorage.chatSessionId`
- Restore on component mount
- Clear on "New Chat" button click
- Messages automatically load via Convex `useQuery`

### Input Area
- Textarea with min-height 60px, max-height 120px
- Auto-resize with `resize-none`
- Send on Enter, Shift+Enter for new line
- Disable input when `isSending`
- Show helper text: "Press Enter to send, Shift+Enter for new line"

## 14. Alpha Arena Style Checklist

- [ ] Horizontal ticker bar at top showing all active pairs
- [ ] Minimal header (48px height)
- [ ] Large account value display with compact stats
- [ ] Chart with reduced height (400px) and minimal padding
- [ ] Borderless cards where appropriate
- [ ] Tight grid layouts for metrics
- [ ] Small text sizes (10-12px) for secondary info
- [ ] No excessive animations or motion
- [ ] Strategy chat button in bottom-right with smooth animations

