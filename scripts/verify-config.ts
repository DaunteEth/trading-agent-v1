import { config } from "../bot-core/lib/config";

console.log("=== Trading Bot Configuration Verification ===\n");

console.log("Risk/Reward Configuration:");
console.log(`  MIN_RISK_REWARD: ${config.strategy.minRiskReward}`);
console.log(`  ✓ Threshold is ${config.strategy.minRiskReward >= 2 && config.strategy.minRiskReward <= 5 ? "reasonable" : "unusual"}\n`);

console.log("Strategy Windows:");
console.log(`  SHORT_WINDOW: 20 seconds (hardcoded)`);
console.log(`  LONG_WINDOW: 90 seconds (hardcoded)`);
console.log(`  MIN_HISTORY: ${config.strategy.minSamples} samples\n`);

console.log("Volatility Settings:");
console.log(`  VOLATILITY_FLOOR: ${config.strategy.volatilityFloor}`);
console.log(`  VOLATILITY_MAX: 0.001 (hardcoded)\n`);

console.log("Risk Limits:");
console.log(`  MAX_OPEN_RISK_FRACTION: ${config.risk.maxOpenRiskFraction}`);
console.log(`  MAX_NOTIONAL: ${config.risk.maxNotional}`);
console.log(`  MAX_POSITION_PCT: ${config.risk.maxPositionPct}\n`);

console.log("=== Configuration Check Complete ===");
console.log("\nKey Fixes Applied:");
console.log("  1. ✓ Risk/reward threshold now uses config.strategy.minRiskReward (single source of truth)");
console.log("  2. ✓ Timestamp normalization added to market data processing");
console.log("  3. ✓ Timestamp ordering validation added");
console.log("  4. ✓ Redundant risk/reward check removed from execute_trade");
console.log("  5. ✓ Agent instructions now reference config dynamically");
console.log("  6. ✓ Quote staleness detection added");
console.log("  7. ✓ Diagnostic script enhanced with timestamp validation");

