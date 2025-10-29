import { describe, expect, it } from "vitest";
import { computeStrategySnapshot } from "../strategy/tools";

describe("computeStrategySnapshot", () => {
	it("returns neutral snapshot when no data", () => {
		const snapshot = computeStrategySnapshot({
			priceHistory: [],
			timestamps: [],
			cooldownUntil: null,
		});
		expect(snapshot.momentumScore).toBe(0);
		expect(snapshot.volatility).toBe(0);
		expect(snapshot.cooldownActive).toBe(false);
		expect(snapshot.signal).toBe("HOLD");
		expect(snapshot.lastPrice).toBeNull();
		expect(snapshot.volatilityGate).toBe(true);
		expect(snapshot.historyGate).toBe(true);
		expect(snapshot.momentumGate).toBe(true);
		expect(snapshot.momentumShortThreshold).toBeGreaterThan(0);
		expect(snapshot.momentumLongThreshold).toBeGreaterThan(0);
	});

	it("produces BUY signal during sustained uptrend when risk/reward is favourable", () => {
		const now = Date.now();
		const supportSegment = Array.from(
			{ length: 10 },
			(_, idx) => 152.84 + Math.cos(idx / 2) * 0.01,
		);
		const resistanceSegment = Array.from(
			{ length: 19 },
			(_, idx) => 210 + Math.sin(idx / 3) * 0.5,
		);
		const rampSegment = Array.from(
			{ length: 91 },
			(_, idx) => 152.86 + idx * 0.05 + Math.sin(idx / 2) * 0.2,
		);
		const prices = [...supportSegment, ...resistanceSegment, ...rampSegment];
		const timestamps = prices.map(
			(_, idx) => now - (prices.length - idx) * 1_000,
		);

		const snapshot = computeStrategySnapshot({
			priceHistory: prices,
			timestamps,
			cooldownUntil: null,
			positionSize: 0,
			openRiskFraction: 0,
		});

		expect(snapshot.signal).toBe("BUY");
		expect(snapshot.momentumShort).toBeGreaterThan(0);
		expect(snapshot.confidence).toBeGreaterThan(0);
		expect(snapshot.riskRewardRatio).not.toBeNull();
		expect(snapshot?.riskRewardRatio ?? 0).toBeGreaterThanOrEqual(3);
		expect(snapshot.lastPrice).toBeGreaterThan(0);
		expect(snapshot.volatilityGate).toBe(false);
		expect(snapshot.historyGate).toBe(false);
		expect(snapshot.momentumGate).toBe(false);
	});

	it("produces SELL signal during downtrend when a position exists", () => {
		const now = Date.now();
		const timestamps = Array.from({ length: 120 }, (_, idx) => now - (120 - idx) * 1_000);
		const prices = timestamps.map(
			(_, idx) => 120 - idx * 0.2 + Math.sin(idx / 2) * 0.12,
		);

		const snapshot = computeStrategySnapshot({
			priceHistory: prices,
			timestamps,
			cooldownUntil: null,
			positionSize: 0.2,
		});

		expect(snapshot.signal).toBe("SELL");
		expect(snapshot.momentumShort).toBeLessThan(0);
		expect(snapshot.targetPositionSize).toBe(0);
		expect(snapshot.lastPrice).toBeGreaterThan(0);
		expect(snapshot.momentumGate).toBe(false);
	});
});
