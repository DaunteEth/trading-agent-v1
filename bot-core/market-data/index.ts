import {
	MarketDataClient,
	type MarketDataClientOptions,
} from "./client";
import { config } from "../lib/config";
import { marketState } from "./state";
import { updateMarkPricesFromQuotes } from "../execution/executor";
import { normalizeHyperliquidTimestamp } from "../lib/timestamp-utils";

interface MarketDataServiceOptions extends MarketDataClientOptions {
	url?: string;
	drain?: {
		intervalMs?: number;
		batchSize?: number;
		maxQueueLength?: number;
	};
}

export function createMarketDataService(
	coins: string[],
	options: MarketDataServiceOptions = {},
): MarketDataClient {
	const {
		url = process.env.HYPERLIQUID_WS_URL ?? config.hyperliquidWsUrl,
		drain,
		...clientOptions
	} = options;
	const client = new MarketDataClient(url, clientOptions);
	client.on("quote", (quote) => {
		marketState.updateQuote(quote);
		// Update mark prices for positions when quotes arrive
		void updateMarkPricesFromQuotes(); // Fire and forget - don't block market data updates
	});
	client.on("trades", (payload) => {
		const trades = Array.isArray(payload)
			? payload
			: Array.isArray((payload as any)?.data)
				? (payload as any).data
				: [];
		for (const trade of trades) {
			if (typeof trade !== "object" || trade === null) continue;
			const { coin, px, sz, time } = trade as {
				coin: string;
				px: string;
				sz: string;
				time: number;
			};
			if (!coin || !time) continue;
			const price = Number(px);
			const size = Number(sz);
			if (Number.isNaN(price) || price <= 0) continue;
			
			// Normalize timestamp to milliseconds
			const normalizedTime = normalizeHyperliquidTimestamp(time);
			
			marketState.pushTrade(coin, {
				price,
				size: Number.isNaN(size) ? 0 : size,
				ts: normalizedTime,
			});
		}
	});
	client.on("error", (error) => {
		console.error("Market data error", error);
	});

	client.connect();
	if (drain) {
		client.configureDrain(drain);
	}
	for (const coin of coins) {
		client.subscribeTrades(coin);
		client.subscribeBbo(coin);
	}
	return client;
}

export { marketState };
