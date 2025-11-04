# AI-Driven Backtesting System

## Overview

The backtesting system uses the **actual trading agent** to test strategy performance against historical data. This ensures backtest results accurately reflect live trading behavior.

## How It Works

1. **Historical Data Collection**: Bot automatically records OHLCV candles to Convex while running
2. **AI Backtest Execution**: Convex action replays historical candles, invoking the same strategy logic as live trading
3. **Results Storage**: Metrics (P&L, win rate, Sharpe ratio, drawdown) stored in Convex for analysis
4. **UI Integration**: Run backtests directly from the BACKTESTING page

## Running Backtests

### From UI (Recommended)
1. Navigate to **BACKTESTING** tab
2. Select coin, timeframe, and date range
3. Choose sampling factor:
   - Fast (5): Decision every 5 candles
   - Normal (10): Decision every 10 candles  
   - Slow (20): Decision every 20 candles
4. Click "Run Backtest"
5. Results appear below when complete

### Key Features
- ✅ Uses ACTUAL trading agent (same AI model as live)
- ✅ Applies same strategy configuration and adaptive parameters
- ✅ Respects all risk limits and rules
- ✅ Processes candles sequentially (realistic time simulation)
- ✅ No file creation - all data in Convex
- ✅ Results viewable in UI immediately

## Data Requirements

Backtests require historical candle data:
- **Automatic Collection**: Bot stores candles to Convex while running
- **Duration**: Need at least 120 candles (minimum for indicators)
- **Availability**: Check BACKTESTING page for available date ranges

## Metrics Explained

- **Total Trades**: Number of buy/sell pairs executed
- **Win Rate**: Percentage of profitable trades
- **Total P&L**: Net profit/loss in USD
- **Sharpe Ratio**: Risk-adjusted return (higher = better)
- **Max Drawdown**: Largest peak-to-trough decline
- **Avg Trade P&L**: Average profit per trade

## Supported Coins

All active tickers configured in Convex:
- BTC, ETH, SOL, BNB, SUI, LINK, ZEC, HYPE

## Troubleshooting

### "No historical data found"
- Ensure bot has been running for the selected period
- Check that data exists: `npx convex run dataCollection/getHistoricalCandles:getHistoricalCandles '{"coin":"BTC","timeframe":"3min","startTimestamp":0,"endTimestamp":9999999999999,"limit":1}'`

### "Insufficient data"
- Need minimum 120 candles for indicators
- Try a longer date range or smaller timeframe

### Backtest returns 0 trades
- Strategy may be too conservative for the period
- Try adjusting volatility floor or risk/reward settings
- Check if cooldown is enabled (may block trades)

## Architecture

- **Convex Action**: `convex/backtesting/runAIBacktest.ts`
- **Data Source**: `convex/dataCollection/getHistoricalCandles.ts`
- **Results Storage**: `convex/backtesting/storeBacktestResults.ts`
- **UI Component**: `ui/src/components/backtesting/BacktestRunner.tsx`
- **Results Display**: `ui/src/components/dashboard/BacktestResults.tsx`

## Performance Optimization

- Sampling factor controls execution speed vs. accuracy
- Higher sampling = faster backtest, fewer decisions
- 3min timeframe with sampling=10 → decision every 30 minutes
- 1min timeframe with sampling=5 → decision every 5 minutes

## Integration with Analysis Agent

The analysis agent can:
- Compare backtest results to live trading performance
- Identify strategy drift or overfitting
- Recommend parameter adjustments based on backtest data
- Access: Use `get_backtest_results` and `compare_backtest_to_live` tools
