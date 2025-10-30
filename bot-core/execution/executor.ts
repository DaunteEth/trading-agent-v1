import { api } from "../../convex/_generated/api";
import { config } from "../lib/config";
import { getConvexClient } from "../lib/convex-client";
import { marketState } from "../market-data";
import type {
	CadenceLabel,
	PortfolioState,
	PositionLot,
	StrategySnapshot,
	TradeLogEntry,
	TradeSide,
} from "../lib/types";

const EPSILON = 1e-8;

const HYDRATION_CHECK_INTERVAL_MS = 5_000;
const MARK_PRICE_UPDATE_INTERVAL_MS = 5_000; // Batch mark price updates every 5 seconds

let lastMarkPriceUpdateMs = 0;
let pendingMarkPriceUpdates = false;

type StoredPosition = {
	size?: number;
	avgEntryPrice?: number;
	lots?: Array<{ size?: number; price?: number; openedAt?: number }>;
	stopPrice?: number;
	targetPrice?: number;
};

type StoredBotStateDoc = {
	balance?: number;
	realizedPnl?: number;
	openRisk?: number;
	equity?: number;
	ts?: number;
	markPrices?: Record<string, number>;
	positions?: Record<string, StoredPosition>;
	_creationTime?: number;
};

const portfolio: PortfolioState = {
	balance: config.paperStartingBalance,
	positions: {},
	updatedAt: Date.now(),
	realizedPnl: 0,
	markPrices: {},
	openRisk: 0,
	equity: config.paperStartingBalance,
};
let lastHydratedSnapshotTs = portfolio.updatedAt;
let lastHydrationCheckMs = 0;

function cloneLots(lots: PositionLot[]): PositionLot[] {
	return lots.map((lot) => ({ ...lot }));
}

function getMarkPriceForAsset(asset: string, fallback?: number): number {
	const stored = portfolio.markPrices[asset];
	if (stored !== undefined) return stored;
	if (fallback !== undefined) return fallback;
	const position = portfolio.positions[asset];
	if (!position) return 0;
	return position.avgEntryPrice;
}

function computePreTradeEquity(overrideCoin: string, overridePrice: number): number {
	let equity = portfolio.balance;
	for (const [asset, position] of Object.entries(portfolio.positions)) {
		if (position.size <= EPSILON) continue;
		const markPrice =
			asset === overrideCoin
				? overridePrice
				: getMarkPriceForAsset(asset, position.avgEntryPrice);
		equity += position.size * markPrice;
	}
	return equity;
}

function recomputePortfolioMetrics(coin: string, price: number) {
	if (portfolio.positions[coin] && portfolio.positions[coin].size > EPSILON) {
		portfolio.markPrices[coin] = price;
	} else {
		delete portfolio.markPrices[coin];
	}

	let openRisk = 0;
	let equity = portfolio.balance;

	for (const [asset, position] of Object.entries(portfolio.positions)) {
		if (position.size <= EPSILON) continue;
		const markPrice =
			asset === coin
				? price
				: getMarkPriceForAsset(asset, position.avgEntryPrice);
		openRisk += Math.abs(position.size * markPrice);
		equity += position.size * markPrice;
	}

	portfolio.openRisk = openRisk;
	portfolio.equity = equity;
}

export function updateMarkPricesFromQuotes(): void {
	const now = Date.now();
	
	// Don't update if portfolio isn't initialized
	if (!portfolio.updatedAt || portfolio.updatedAt === 0) {
		return;
	}
	
	// Update mark prices from marketState for all positions
	let hasUpdates = false;
	for (const [coin, position] of Object.entries(portfolio.positions)) {
		if (position.size <= EPSILON) continue;
		
		const quote = marketState.getQuote(coin);
		if (!quote) continue;
		
		// Use mid price (average of bid/ask) or last price
		const markPrice = 
			quote.bid && quote.ask
				? (quote.bid + quote.ask) / 2
				: quote.last ?? position.avgEntryPrice;
		
		if (markPrice > 0 && markPrice !== portfolio.markPrices[coin]) {
			portfolio.markPrices[coin] = markPrice;
			hasUpdates = true;
		}
	}
	
	// Recompute equity and open risk if mark prices changed
	if (hasUpdates) {
		let openRisk = 0;
		let equity = portfolio.balance;
		
		for (const [asset, position] of Object.entries(portfolio.positions)) {
			if (position.size <= EPSILON) continue;
			const markPrice = portfolio.markPrices[asset] ?? position.avgEntryPrice;
			openRisk += Math.abs(position.size * markPrice);
			equity += position.size * markPrice;
		}
		
		portfolio.openRisk = openRisk;
		portfolio.equity = equity;
		pendingMarkPriceUpdates = true;
	}
	
	// Batch persist to Convex every MARK_PRICE_UPDATE_INTERVAL_MS
	if (pendingMarkPriceUpdates && now - lastMarkPriceUpdateMs >= MARK_PRICE_UPDATE_INTERVAL_MS) {
		portfolio.updatedAt = now;
		lastMarkPriceUpdateMs = now;
		pendingMarkPriceUpdates = false;
		
		const convex = getConvexClient();
		
		// FIXED: Always update state when mark prices change, regardless of balance
		// This ensures state syncs even when portfolio is underwater
		if (portfolio.updatedAt > 0 && Object.keys(portfolio.positions).length > 0) {
			void convex
				.mutation(api.botState.upsert.upsertState, {
					timestamp: portfolio.updatedAt,
					balance: portfolio.balance,
					realizedPnl: portfolio.realizedPnl,
					openRisk: portfolio.openRisk,
					equity: portfolio.equity,
					markPrices: portfolio.markPrices,
					positions: Object.fromEntries(
						Object.entries(portfolio.positions).map(([asset, position]) => [
							asset,
							{
								size: position.size,
								avgEntryPrice: position.avgEntryPrice,
								lots: position.lots.map((lot) => ({ ...lot })),
								...(position.stopPrice !== undefined && { stopPrice: position.stopPrice }),
								...(position.targetPrice !== undefined && { targetPrice: position.targetPrice }),
							},
						]),
					),
				})
				.catch((error) => {
					console.error("Convex mark price update failed", error);
				});
		}
	}
}

export interface ExecutionRequest {
	coin: string;
	side: TradeSide;
	size: number;
	price: number;
	rationale: string;
	filters: StrategySnapshot;
	latencyMs: number;
	cadence?: CadenceLabel;
}

export interface ExecutionResult {
	success: boolean;
	message: string;
	logEntry?: TradeLogEntry;
}

export async function executePaperTrade(request: ExecutionRequest): Promise<ExecutionResult> {
	const { coin, side, size, price } = request;
	if (size <= 0) {
		return { success: false, message: "Trade size must be positive." };
	}

	const notional = size * price;
	if (notional < config.strategy.minTradeNotional) {
		return { 
			success: false, 
			message: `Trade notional $${notional.toFixed(2)} below minimum $${config.strategy.minTradeNotional}` 
		};
	}
	if (side === "buy" && notional > config.risk.maxNotional) {
		return { success: false, message: "Trade exceeds max notional." };
	}

	const existingPositionRecord = portfolio.positions[coin];
	const normalizedLots: PositionLot[] = existingPositionRecord
		? existingPositionRecord.lots && existingPositionRecord.lots.length > 0
			? existingPositionRecord.lots
			: existingPositionRecord.size > 0
				? [
						{
							size: existingPositionRecord.size,
							price: existingPositionRecord.avgEntryPrice,
							openedAt:
								existingPositionRecord.lots?.[0]?.openedAt ??
								portfolio.updatedAt,
						},
					]
				: []
		: [];

	const existingPosition = {
		size: existingPositionRecord?.size ?? 0,
		avgEntryPrice: existingPositionRecord?.avgEntryPrice ?? 0,
		lots: normalizedLots,
	};

	let realizedPnl: number | undefined;
	let positionSizeAfter: number | undefined;
	let lotsAfterTrade: PositionLot[] = cloneLots(existingPosition.lots);
	const existingNotional = existingPosition.size * price;

	const symbolCap =
		config.risk.maxUnitsBySymbol[coin] ??
		config.risk.maxUnitsBySymbol.DEFAULT ??
		Number.POSITIVE_INFINITY;

	if (side === "buy") {
		const remainingUnits = Math.max(0, symbolCap - existingPosition.size);
		if (remainingUnits <= EPSILON) {
			return {
				success: false,
				message: "Per-asset unit cap reached; cannot increase position.",
			};
		}
		if (size - remainingUnits > EPSILON) {
			return {
				success: false,
				message: `Trade exceeds remaining unit capacity (${remainingUnits.toFixed(
					4,
				)}).`,
			};
		}
		if (notional > portfolio.balance + EPSILON) {
			return { success: false, message: "Insufficient balance." };
		}

		const equityBefore = computePreTradeEquity(coin, price);
		const maxPositionNotional = config.risk.maxPositionPct * equityBefore;
		const projectedNotional = existingNotional + notional;
		if (projectedNotional - maxPositionNotional > EPSILON) {
			return {
				success: false,
				message: "Trade exceeds position allocation.",
			};
		}

		const projectedOpenRisk = portfolio.openRisk + notional;
		if (
			equityBefore > 0 &&
			projectedOpenRisk / equityBefore >=
				config.risk.maxOpenRiskFraction - 1e-4
		) {
			return {
				success: false,
				message: "Open risk limit reached; skipping additional buys.",
			};
		}
	}

	if (side === "buy") {
		portfolio.balance -= notional;
		lotsAfterTrade = [
			...lotsAfterTrade,
			{ size, price, openedAt: Date.now() },
		];
		const newSize = lotsAfterTrade.reduce((acc, lot) => acc + lot.size, 0);
		const newAvg =
			newSize === 0
				? price
				: lotsAfterTrade.reduce(
						(acc, lot) => acc + lot.size * lot.price,
						0,
					) / newSize;
		
		// Extract stop/target prices from filters for long positions
		const stopPrice = request.filters.stopPrice ?? undefined;
		const targetPrice = request.filters.targetPrice ?? undefined;
		
		portfolio.positions[coin] = {
			size: newSize,
			avgEntryPrice: newAvg,
			lots: cloneLots(lotsAfterTrade),
			stopPrice,
			targetPrice,
		};
		positionSizeAfter = newSize;
	} else {
		if (existingPosition.size + EPSILON < size) {
			return { success: false, message: "Position too small to sell." };
		}
		const proceeds = notional;
		portfolio.balance += proceeds;
		let remainingToSell = size;
		const updatedLots: PositionLot[] = [];
		realizedPnl = 0;
		for (const lot of lotsAfterTrade) {
			if (remainingToSell <= EPSILON) {
				updatedLots.push(lot);
				continue;
			}
			if (lot.size <= remainingToSell + EPSILON) {
				realizedPnl += (price - lot.price) * lot.size;
				remainingToSell -= lot.size;
			} else {
				realizedPnl += (price - lot.price) * remainingToSell;
				updatedLots.push({
					...lot,
					size: lot.size - remainingToSell,
				});
				remainingToSell = 0;
			}
		}
		if (remainingToSell > EPSILON) {
			return { success: false, message: "Position too small to sell." };
		}
		portfolio.realizedPnl += realizedPnl;
		lotsAfterTrade = updatedLots.filter((lot) => lot.size > EPSILON);
		const remainingSize = lotsAfterTrade.reduce(
			(acc, lot) => acc + lot.size,
			0,
		);
		if (remainingSize <= EPSILON) {
			delete portfolio.positions[coin];
			positionSizeAfter = 0;
		} else {
			const newAvg =
				lotsAfterTrade.reduce(
					(acc, lot) => acc + lot.size * lot.price,
					0,
				) / remainingSize;
			// Preserve stop/target prices if position remains
			const existingPosition = portfolio.positions[coin];
			portfolio.positions[coin] = {
				size: remainingSize,
				avgEntryPrice: newAvg,
				lots: cloneLots(lotsAfterTrade),
				stopPrice: existingPosition?.stopPrice,
				targetPrice: existingPosition?.targetPrice,
			};
			positionSizeAfter = remainingSize;
		}
	}

	recomputePortfolioMetrics(coin, price);

	portfolio.updatedAt = Date.now();
	lastHydratedSnapshotTs = portfolio.updatedAt;
	const balanceAfter = portfolio.balance;
	const equityAfter = portfolio.equity;
	const openRiskAfter = portfolio.openRisk;
	const lotsPayload =
		lotsAfterTrade.length > 0 ? JSON.stringify(lotsAfterTrade) : undefined;
	const filtersPayload = JSON.stringify(request.filters);
	const cadence = request.cadence ?? "high";

	const logEntry: TradeLogEntry = {
		ts: portfolio.updatedAt,
		coin,
		side,
		size,
		fillPrice: price,
		latencyMs: request.latencyMs,
		rationale: request.rationale,
		filters: filtersPayload,
		realizedPnl: realizedPnl ?? 0,
		positionSizeAfter,
		lotsAfter: lotsPayload,
		cadence,
		balanceAfter,
		equityAfter,
		openRiskAfter,
		stopPrice: side === "buy" ? request.filters.stopPrice ?? undefined : undefined,
		targetPrice: side === "buy" ? request.filters.targetPrice ?? undefined : undefined,
		entryPrice: side === "buy" ? price : (existingPositionRecord?.avgEntryPrice ?? undefined),
	};

	const convex = getConvexClient();

	// Log trade first (primary event)
	try {
		await convex.mutation(api.trades.logTrade.logTrade, { trade: logEntry });
	} catch (error) {
		console.error("Failed to log trade to Convex:", error);
		// Continue - don't fail the trade because of logging
	}

	// Update bot state (secondary, can be eventual)
	// Only upsert if portfolio has valid data
	if (portfolio.updatedAt > 0) {
		void convex
			.mutation(api.botState.upsert.upsertState, {
				timestamp: portfolio.updatedAt,
				balance: portfolio.balance,
				realizedPnl: portfolio.realizedPnl,
				openRisk: portfolio.openRisk,
				equity: portfolio.equity,
				markPrices: portfolio.markPrices,
				positions: Object.fromEntries(
					Object.entries(portfolio.positions).map(([asset, position]) => [
						asset,
						{
							size: position.size,
							avgEntryPrice: position.avgEntryPrice,
							lots: position.lots.map((lot) => ({ ...lot })),
							...(position.stopPrice !== undefined && { stopPrice: position.stopPrice }),
							...(position.targetPrice !== undefined && { targetPrice: position.targetPrice }),
						},
					]),
				),
			})
			.catch((error) => {
				console.error("Failed to update bot state in Convex:", error);
				// Non-blocking - state will sync on next update
			});
	}

	return {
		success: true,
		message: `Executed ${side} ${size} ${coin} @ ${price}`,
		logEntry,
	};
}

export async function ensurePortfolioHydrated(force = false): Promise<void> {
	const now = Date.now();
	if (!force && now - lastHydrationCheckMs < HYDRATION_CHECK_INTERVAL_MS) {
		return;
	}
	lastHydrationCheckMs = now;
	try {
		const convex = getConvexClient();
		const latest = await convex.query(
			api.botState.getLatest.getLatest,
			{},
		);
		if (!latest) {
			if (force) {
				resetPortfolioState();
			} else {
				// Initialize with default values if no state exists
				if (!portfolio.updatedAt || portfolio.updatedAt === 0) {
					resetPortfolioState();
				}
			}
			return;
		}
		const doc = latest as StoredBotStateDoc;
		const snapshotTs =
			typeof doc.ts === "number" ? doc.ts : doc._creationTime ?? now;
		if (!force && snapshotTs <= lastHydratedSnapshotTs) {
			return;
		}

		portfolio.balance = doc.balance ?? config.paperStartingBalance;

		const storedPositions = doc.positions ?? {};

		const hydratedPositions: PortfolioState["positions"] = {};
		for (const [asset, position] of Object.entries(storedPositions)) {
			const size = position.size ?? 0;
			const avgEntryPrice = position.avgEntryPrice ?? 0;
			const lots =
				position.lots?.map((lot) => ({
					size: lot.size ?? 0,
					price: lot.price ?? avgEntryPrice,
					openedAt: lot.openedAt ?? snapshotTs,
				})) ?? [];
			hydratedPositions[asset] = {
				size,
				avgEntryPrice,
				lots,
				stopPrice: position.stopPrice,
				targetPrice: position.targetPrice,
			};
		}
		portfolio.positions = hydratedPositions;

		portfolio.realizedPnl = doc.realizedPnl ?? 0;
		portfolio.markPrices = { ...(doc.markPrices ?? {}) };
		for (const [asset, position] of Object.entries(portfolio.positions)) {
			if (!Number.isFinite(portfolio.markPrices[asset])) {
				portfolio.markPrices[asset] = position.avgEntryPrice;
			}
		}

		if (Object.keys(portfolio.positions).length === 0) {
			portfolio.openRisk = 0;
			portfolio.equity = portfolio.balance;
		} else {
			for (const [asset, position] of Object.entries(portfolio.positions)) {
				const markPrice =
					portfolio.markPrices[asset] ?? position.avgEntryPrice;
				recomputePortfolioMetrics(asset, markPrice);
			}
		}

		portfolio.updatedAt = snapshotTs;
		lastHydratedSnapshotTs = snapshotTs;
	} catch (error) {
		console.error("Failed to hydrate portfolio from Convex:", error);
		// Initialize with default values on error to prevent startup failure
		if (!portfolio.updatedAt || portfolio.updatedAt === 0) {
			console.log("Initializing portfolio with default values due to hydration error");
			resetPortfolioState();
		}
	}
}

export function getPortfolioState(): Readonly<PortfolioState> {
	const clonedPositions: PortfolioState["positions"] = Object.fromEntries(
		Object.entries(portfolio.positions).map(([asset, position]) => [
			asset,
			{
				size: position.size,
				avgEntryPrice: position.avgEntryPrice,
				lots: position.lots.map((lot) => ({ ...lot })),
				stopPrice: position.stopPrice,
				targetPrice: position.targetPrice,
			},
		]),
	);
	return {
		balance: portfolio.balance,
		positions: clonedPositions,
		updatedAt: portfolio.updatedAt,
		realizedPnl: portfolio.realizedPnl,
		markPrices: { ...portfolio.markPrices },
		openRisk: portfolio.openRisk,
		equity: portfolio.equity,
	};
}

export function resetPortfolioState(
	options: { balance?: number; markPrices?: Record<string, number> } = {},
): void {
	const balance = options.balance ?? config.paperStartingBalance;
	portfolio.balance = balance;
	portfolio.positions = {};
	portfolio.updatedAt = Date.now();
	portfolio.realizedPnl = 0;
	portfolio.markPrices = { ...(options.markPrices ?? {}) };
	portfolio.openRisk = 0;
	portfolio.equity = balance;
	lastHydratedSnapshotTs = portfolio.updatedAt;
}
