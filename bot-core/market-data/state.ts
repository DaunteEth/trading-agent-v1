import { config } from "../lib/config";
import type { MarketQuote } from "../lib/types";

const MAX_HISTORY = Math.max(
	config.strategy.supportResistanceLookbackSamples * 2,
	Math.ceil(config.strategy.minSamples * 3),
	360,
);

type TradeEntry = {
	price: number;
	size: number;
	ts: number;
};

class MarketState {
	private quotes = new Map<string, MarketQuote>();
	private trades = new Map<string, TradeEntry[]>();

	updateQuote(quote: MarketQuote) {
		this.quotes.set(quote.coin, quote);
	}

	pushTrade(coin: string, trade: TradeEntry) {
		const history = this.trades.get(coin) ?? [];
		history.push(trade);
		if (history.length > MAX_HISTORY) {
			history.splice(0, history.length - MAX_HISTORY);
		}
		this.trades.set(coin, history);
	}

	getQuote(coin: string): MarketQuote | undefined {
		return this.quotes.get(coin);
	}

	getPrices(coin: string): number[] {
		return (this.trades.get(coin) ?? []).map((trade) => trade.price);
	}

	getTimestamps(coin: string): number[] {
		return (this.trades.get(coin) ?? []).map((trade) => trade.ts);
	}
}

export const marketState = new MarketState();

export type { TradeEntry };
