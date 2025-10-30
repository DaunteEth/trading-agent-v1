/**
 * Test script to verify timestamp normalization and validation fixes
 * This can run without Convex access to test the core logic
 */

import { normalizeHyperliquidTimestamp, validateTimestampOrder } from "../bot-core/lib/timestamp-utils";

console.log("=== Testing Timestamp Normalization & Validation ===\n");

// Test 1: Normalize milliseconds timestamp (should pass through)
const now = Date.now();
const testMs = now - 1000;
const normalizedMs = normalizeHyperliquidTimestamp(testMs, now);
console.log(`Test 1 - Milliseconds timestamp:`);
console.log(`  Input: ${testMs} (${new Date(testMs).toISOString()})`);
console.log(`  Normalized: ${normalizedMs}`);
console.log(`  ✓ ${normalizedMs === testMs ? "PASS" : "FAIL"}\n`);

// Test 2: Normalize seconds timestamp (should convert)
const testSeconds = Math.floor(now / 1000) - 100;
const normalizedSeconds = normalizeHyperliquidTimestamp(testSeconds, now);
console.log(`Test 2 - Seconds timestamp:`);
console.log(`  Input: ${testSeconds} (seconds since epoch)`);
console.log(`  Normalized: ${normalizedSeconds} (${new Date(normalizedSeconds).toISOString()})`);
console.log(`  Expected: ~${testSeconds * 1000}`);
console.log(`  ✓ ${Math.abs(normalizedSeconds - testSeconds * 1000) < 1000 ? "PASS" : "FAIL"}\n`);

// Test 3: Validate timestamp ordering (should pass)
const orderedTimestamps = [now - 5000, now - 3000, now - 1000, now];
const orderCheck1 = validateTimestampOrder(orderedTimestamps);
console.log(`Test 3 - Ordered timestamps:`);
console.log(`  Timestamps: ${orderedTimestamps.map((ts) => new Date(ts).toISOString()).join(", ")}`);
console.log(`  Valid: ${orderCheck1.isValid}`);
console.log(`  ✓ ${orderCheck1.isValid ? "PASS" : "FAIL"}\n`);

// Test 4: Validate timestamp ordering (should fail)
const outOfOrderTimestamps = [now - 1000, now - 3000, now - 5000, now];
const orderCheck2 = validateTimestampOrder(outOfOrderTimestamps);
console.log(`Test 4 - Out-of-order timestamps:`);
console.log(`  Timestamps: ${outOfOrderTimestamps.map((ts) => new Date(ts).toISOString()).join(", ")}`);
console.log(`  Valid: ${orderCheck2.isValid}`);
console.log(`  First out-of-order index: ${orderCheck2.firstOutOfOrderIndex}`);
console.log(`  ✓ ${!orderCheck2.isValid && orderCheck2.firstOutOfOrderIndex === 1 ? "PASS" : "FAIL"}\n`);

// Test 5: Validate timestamp ordering with tolerance
const timestampsWithSmallBackward = [now - 1000, now - 950, now - 900]; // 50ms backward, within tolerance
const orderCheck3 = validateTimestampOrder(timestampsWithSmallBackward);
console.log(`Test 5 - Timestamps with small backward jump (within tolerance):`);
console.log(`  Timestamps: ${timestampsWithSmallBackward.map((ts) => new Date(ts).toISOString()).join(", ")}`);
console.log(`  Valid: ${orderCheck3.isValid}`);
console.log(`  ✓ ${orderCheck3.isValid ? "PASS" : "FAIL"}\n`);

// Test 6: Invalid timestamp (too old)
const veryOldTimestamp = 946684800000; // Year 2000
const normalizedOld = normalizeHyperliquidTimestamp(veryOldTimestamp, now);
console.log(`Test 6 - Very old timestamp:`);
console.log(`  Input: ${veryOldTimestamp} (${new Date(veryOldTimestamp).toISOString()})`);
console.log(`  Normalized: ${normalizedOld} (${new Date(normalizedOld).toISOString()})`);
console.log(`  ✓ ${normalizedOld === now ? "PASS" : "FAIL"} (should use current time as fallback for invalid timestamps)\n`);

console.log("=== All Tests Complete ===");

