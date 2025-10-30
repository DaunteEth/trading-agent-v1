# Dashboard UI

Simple HTML/JavaScript dashboard for monitoring the Agent Money trading bot.

## Setup

1. Open `ui/index.html` in a browser
2. When prompted, enter your Convex URL (from `.env.local` as `CONVEX_URL`)
3. Or set it programmatically by adding this to `index.html` before the dashboard.js script:
   ```html
   <script>
     window.CONVEX_URL = 'YOUR_CONVEX_URL_HERE';
   </script>
   ```

## Features

- **Real-time Account Value Chart**: Shows equity over time with tooltips
- **Performance Metrics**: Displays realized P&L, trade count, win rate, open risk
- **Trade List**: Recent trades with rationale expandable modals
- **Bot Configuration**: View current strategy and risk parameters
- **Time Range Selector**: Filter chart data by 72H or ALL
- **Auto-refresh**: Updates every 5 seconds

## Components

- `index.html`: Main dashboard layout
- `dashboard.js`: Dashboard logic and Convex integration

## Dependencies

- Chart.js (loaded from CDN)
- Convex browser client (loaded from CDN)

## Notes

- The dashboard uses Convex queries for data fetching
- All queries include pagination support for large datasets
- Mobile-responsive design with CSS Grid/Flexbox
- Clean, modern UI matching the reference image aesthetic

