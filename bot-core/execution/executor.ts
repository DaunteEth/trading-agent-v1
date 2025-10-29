import { api } from "../../convex/_generated/api";
import { config } from "../lib/config";
import { getConvexClient } from "../lib/convex-client";
import type {
	CadenceLabel,
	PortfolioState,
	PositionLot,
	StrategySnapshot,
	TradeLogEntry,
	TradeSide,
} from "../lib/types";

const EPSILON = 1e-8;

const portfolio: PortfolioState = {
	balance: config.paperStartingBalance,
	positions: {},
	updatedAt: Date.now(),
	realizedPnl: 0,
	markPrices: {},
	openRisk: 0,
	equity: config.paperStartingBalance,
};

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

export function executePaperTrade(request: ExecutionRequest): ExecutionResult {
	const { coin, side, size, price } = request;
	if (size <= 0) {
		return { success: false, message: "Trade size must be positive." };
	}

	const notional = size * price;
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
		portfolio.positions[coin] = {
			size: newSize,
			avgEntryPrice: newAvg,
			lots: cloneLots(lotsAfterTrade),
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
			portfolio.positions[coin] = {
				size: remainingSize,
				avgEntryPrice: newAvg,
				lots: cloneLots(lotsAfterTrade),
			};
			positionSizeAfter = remainingSize;
		}
	}

	recomputePortfolioMetrics(coin, price);

	portfolio.updatedAt = Date.now();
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
		realizedPnl,
		positionSizeAfter,
		lotsAfter: lotsPayload,
		cadence,
		balanceAfter,
		equityAfter,
		openRiskAfter,
	};

	const convex = getConvexClient();
	void convex
		.mutation(api.functions.trades.logTrade.logTrade, { trade: logEntry })
		.catch((error) => {
			console.error("Convex logging failed", error);
		});
	void convex
		.mutation(api.functions.botState.upsert.upsertState, {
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
					},
				]),
			),
		})
		.catch((error) => {
			console.error("Convex botState update failed", error);
		});

	return {
		success: true,
		message: `Executed ${side} ${size} ${coin} @ ${price}`,
		logEntry,
	};
}

export function getPortfolioState(): Readonly<PortfolioState> {
	const clonedPositions: PortfolioState["positions"] = Object.fromEntries(
		Object.entries(portfolio.positions).map(([asset, position]) => [
			asset,
			{
				size: position.size,
				avgEntryPrice: position.avgEntryPrice,
				lots: position.lots.map((lot) => ({ ...lot })),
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
}
