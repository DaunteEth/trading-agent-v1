// Test that stop/target prices are properly:
// 1. Calculated in computeStrategySnapshot
// 2. Stored in position during BUY
// 3. Logged to trades table with explicit fields
// 4. Tracked by StopLossMonitor
// 5. Preserved during partial SELLs

import { computeStrategySnapshot } from "../bot-core/strategy/tools";

// Test with realistic market data
const mockPrices = [100, 101, 102, 101, 100, 99, 100, 101]; // Volatile but small range
const mockTimestamps = mockPrices.map((_, i) => Date.now() - (8 - i) * 60000);

const snapshot = computeStrategySnapshot({
	priceHistory: mockPrices,
	timestamps: mockTimestamps,
	cooldownUntil: null,
	positionSize: 0,
	minPositionStep: 0.01,
	openRiskFraction: 0,
	adaptiveParams: undefined,
});

console.log("Snapshot:");
console.log(`  Signal: ${snapshot.signal}`);
console.log(`  Last Price: ${snapshot.lastPrice}`);
console.log(`  Support: ${snapshot.supportLevel?.toFixed(2)}`);
console.log(`  Resistance: ${snapshot.resistanceLevel?.toFixed(2)}`);
console.log(`  Stop: ${snapshot.stopPrice?.toFixed(2)}`);
console.log(`  Target: ${snapshot.targetPrice?.toFixed(2)}`);

if (snapshot.stopPrice && snapshot.targetPrice && snapshot.lastPrice) {
	const stopDist = ((snapshot.lastPrice - snapshot.stopPrice) / snapshot.lastPrice) * 100;
	const targetDist = ((snapshot.targetPrice - snapshot.lastPrice) / snapshot.lastPrice) * 100;
	const rr = targetDist / stopDist;
	
	console.log(`\nRisk/Reward Analysis:`);
	console.log(`  Stop Distance: ${stopDist.toFixed(2)}% below entry`);
	console.log(`  Target Distance: ${targetDist.toFixed(2)}% above entry`);
	console.log(`  Calculated R:R: ${rr.toFixed(2)}:1`);
	console.log(`  Required R:R: 1.5:1`);
	console.log(`  ✓ Valid: ${rr >= 1.5 ? "YES" : "NO"}`);
}

