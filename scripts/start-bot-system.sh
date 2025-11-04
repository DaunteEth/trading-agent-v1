#!/bin/bash
# Start Bot System - UI-Controlled Trading Bot
# This is the ONLY way to start the bot system

set -e

echo "🚀 Starting Vibe AI Trading Bot System..."
echo ""

# Step 1: Kill any existing instances
echo "1️⃣  Cleaning up old instances..."
killall -9 tsx node 2>/dev/null || true
rm -f /tmp/hyperliquid-bot.lock
sleep 2

# Step 2: Reset bot control state to PAUSED
echo "2️⃣  Resetting bot control to PAUSED state..."
npx convex run botControl/reset:resetToPaused --prod 2>&1 | grep "success\|sessionId" || true

# Step 3: Start bot process (will wait for UI Start button)
echo "3️⃣  Starting bot process (PAUSED, waiting for UI)..."
nohup pnpm exec tsx bot-core/main.ts > /tmp/bot-session-$(date +%s).log 2>&1 </dev/null &
sleep 5

# Step 4: Verify single instance
BOT_COUNT=$(ps aux | grep "tsx bot-core/main.ts" | grep -v grep | wc -l | tr -d ' ')
if [ "$BOT_COUNT" -eq "2" ]; then
  echo "   ✅ Bot process started (PID lock active)"
elif [ "$BOT_COUNT" -gt "2" ]; then
  echo "   ⚠️  WARNING: Multiple instances detected ($BOT_COUNT processes)"
else
  echo "   ❌ Bot failed to start"
  exit 1
fi

echo ""
echo "✅ Bot system ready!"
echo ""
echo "📋 Next steps:"
echo "   1. Open UI: http://localhost:8080"
echo "   2. Click 'Start' button in header (top-right)"
echo "   3. Bot will begin making decisions"
echo ""
echo "📊 Monitor bot:"
echo "   tail -f /tmp/bot-session-*.log"
echo ""
echo "🛑 Stop bot:"
echo "   Click 'Stop' button in UI header"
echo "   OR: killall tsx && rm -f /tmp/hyperliquid-bot.lock"
echo ""

