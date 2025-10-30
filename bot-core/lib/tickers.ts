import EventEmitter from "eventemitter3";
import { api } from "../../convex/_generated/api";
import type { ConvexHttpClient } from "convex/browser";
import { getConvexClient } from "./convex-client";
import { fetchPerpUniverse } from "./hyperliquid";

export interface SubscriptionPreference {
	trades: boolean;
	bbo: boolean;
	l2Book?: boolean;
	candles?: boolean;
}

export interface TickerDefinition {
	symbol: string;
	hyperliquidSymbol: string;
	displayName: string;
	defaultActive: boolean;
	allowTrading: boolean;
	subscriptions: SubscriptionPreference;
	aliases?: string[];
	tags?: string[];
	metadata?: string;
}

export interface TickerState extends TickerDefinition {
	active: boolean;
	listed: boolean;
	resolvedSymbol: string;
	createdAt: number;
	updatedAt: number;
}

export interface TickerChangeEvent {
	ticker: TickerState;
	previousActive?: boolean;
}

type TickerRegistryEvents = {
	change: (event: TickerChangeEvent) => void;
	refresh: (event: { tickers: TickerState[] }) => void;
};

const DEFAULT_TICKERS: TickerDefinition[] = [
	{
		symbol: "BTC",
		hyperliquidSymbol: "BTC",
		displayName: "Bitcoin Perpetual",
		defaultActive: true,
		allowTrading: true,
		subscriptions: { trades: true, bbo: true },
		aliases: ["XBT", "BTC-PERP"],
		tags: ["major"],
	},
	{
		symbol: "ETH",
		hyperliquidSymbol: "ETH",
		displayName: "Ethereum Perpetual",
		defaultActive: true,
		allowTrading: true,
		subscriptions: { trades: true, bbo: true },
		aliases: ["ETH-PERP"],
		tags: ["major"],
	},
	{
		symbol: "SOL",
		hyperliquidSymbol: "SOL",
		displayName: "Solana Perpetual",
		defaultActive: true,
		allowTrading: true,
		subscriptions: { trades: true, bbo: true },
		aliases: ["SOLANA"],
		tags: ["alt", "l1"],
	},
	{
		symbol: "BNB",
		hyperliquidSymbol: "BNB",
		displayName: "BNB Perpetual",
		defaultActive: true,
		allowTrading: true,
		subscriptions: { trades: true, bbo: true },
		aliases: ["BNBCHAIN"],
		tags: ["alt", "l1"],
	},
	{
		symbol: "SUI",
		hyperliquidSymbol: "SUI",
		displayName: "Sui Perpetual",
		defaultActive: true,
		allowTrading: true,
		subscriptions: { trades: true, bbo: true },
		tags: ["alt", "l1"],
	},
	{
		symbol: "LINK",
		hyperliquidSymbol: "LINK",
		displayName: "Chainlink Perpetual",
		defaultActive: true,
		allowTrading: true,
		subscriptions: { trades: true, bbo: true },
		aliases: ["CHAINLINK"],
		tags: ["alt"],
	},
	{
		symbol: "ZEC",
		hyperliquidSymbol: "ZEC",
		displayName: "Zcash Perpetual",
		defaultActive: true,
		allowTrading: true,
		subscriptions: { trades: true, bbo: true },
		aliases: ["Z-CASH", "ZCASH"],
		tags: ["alt"],
	},
	{
		symbol: "HYPE",
		hyperliquidSymbol: "HYPE",
		displayName: "Hyperliquid Token Perpetual",
		defaultActive: true,
		allowTrading: true,
		subscriptions: { trades: true, bbo: true },
		aliases: ["HYPERLIQUID", "HYPERLIQUID_TOKEN"],
		tags: ["ecosystem"],
	},
	{
		symbol: "BASE",
		hyperliquidSymbol: "BASE",
		displayName: "Base L2 Perpetual (Watchlist)",
		defaultActive: false,
		allowTrading: false,
		subscriptions: { trades: true, bbo: true },
		aliases: ["COINBASE_CHAIN"],
		tags: ["watchlist"],
		metadata: "Not currently listed on Hyperliquid perpetual universe; kept for watchlist visibility.",
	},
];

function cloneTicker(ticker: TickerState): TickerState {
	return { ...ticker, aliases: ticker.aliases?.slice(), tags: ticker.tags?.slice() };
}

export class TickerRegistry extends EventEmitter<TickerRegistryEvents> {
	private readonly client: ConvexHttpClient;
	private readonly tickers = new Map<string, TickerState>();
	private isInitialized = false;

	constructor(client: ConvexHttpClient = getConvexClient()) {
		super();
		this.client = client;
	}

	async initialize(options: { overrideActive?: boolean } = {}) {
		if (this.isInitialized) {
			return;
		}
		await this.seedDefaults(Boolean(options.overrideActive));
		await this.loadTickers();
		await this.refreshListings();
		this.isInitialized = true;
	}

	getTickers(): TickerState[] {
		return Array.from(this.tickers.values())
			.map(cloneTicker)
			.sort((a, b) => a.symbol.localeCompare(b.symbol));
	}

	getActiveTickers(): TickerState[] {
		return this.getTickers().filter((ticker) => ticker.active && ticker.listed && ticker.allowTrading);
	}

	getActiveSymbols(): string[] {
		return this.getActiveTickers().map((ticker) => ticker.resolvedSymbol);
	}

	get(symbol: string): TickerState | undefined {
		const ticker = this.tickers.get(symbol);
		return ticker ? cloneTicker(ticker) : undefined;
	}

	async setActive(symbol: string, active: boolean) {
		const ticker = this.tickers.get(symbol);
		if (!ticker) {
			throw new Error(`Unknown ticker: ${symbol}`);
		}
		if (ticker.active === active) {
			return;
		}
		const previousActive = ticker.active;
		ticker.active = active;
		ticker.updatedAt = Date.now();
		try {
		await this.client.mutation(api.tickers.updateTickerState.updateTickerState, {
			symbol: ticker.symbol,
			patch: { active },
		});
		} catch (error) {
			console.warn(`Failed to update ticker ${symbol} state, continuing locally:`, error);
			// Continue with local state even if Convex update fails
		}
		this.emit("change", { ticker: cloneTicker(ticker), previousActive });
	}

	async refreshListings() {
		const universe = await fetchPerpUniverse();
		if (universe.size === 0) {
			console.warn("[tickers] Unable to refresh listings – universe fetch failed");
			const fallbackPatches: Array<{ symbol: string; listed: boolean; resolvedSymbol: string }> = [];
			for (const ticker of this.tickers.values()) {
				if (!ticker.listed && ticker.defaultActive) {
					ticker.listed = true;
					ticker.resolvedSymbol = ticker.hyperliquidSymbol;
					ticker.updatedAt = Date.now();
					fallbackPatches.push({
						symbol: ticker.symbol,
						listed: true,
						resolvedSymbol: ticker.hyperliquidSymbol,
					});
				}
			}
			for (const patch of fallbackPatches) {
				try {
				await this.client.mutation(api.tickers.updateTickerState.updateTickerState, {
					symbol: patch.symbol,
					patch: {
						listed: patch.listed,
						resolvedSymbol: patch.resolvedSymbol,
					},
				});
				} catch (error) {
					console.warn(`Failed to update ticker ${patch.symbol} listing state:`, error);
					// Continue with local state even if Convex update fails
				}
			}
			if (fallbackPatches.length > 0) {
				this.emit("refresh", { tickers: this.getTickers() });
			}
			return;
		}

		const patches: Array<{ symbol: string; listed: boolean; resolvedSymbol: string }> = [];
		const missing: string[] = [];

		for (const ticker of this.tickers.values()) {
			const candidates = [ticker.hyperliquidSymbol, ...(ticker.aliases ?? [])];
			const match = candidates.find((alias) => universe.has(alias));
			const listed = Boolean(match);
			const resolvedSymbol = match ?? ticker.hyperliquidSymbol;

			if (!listed) {
				missing.push(ticker.symbol);
			}

			if (ticker.listed !== listed || ticker.resolvedSymbol !== resolvedSymbol) {
				ticker.listed = listed;
				ticker.resolvedSymbol = resolvedSymbol;
				ticker.updatedAt = Date.now();
				patches.push({
					symbol: ticker.symbol,
					listed,
					resolvedSymbol,
				});
			}
		}

		for (const patch of patches) {
			try {
			await this.client.mutation(api.tickers.updateTickerState.updateTickerState, {
				symbol: patch.symbol,
				patch: {
					listed: patch.listed,
					resolvedSymbol: patch.resolvedSymbol,
				},
			});
			} catch (error) {
				console.warn(`Failed to update ticker ${patch.symbol} listing state:`, error);
				// Continue with local state even if Convex update fails
			}
		}

		if (patches.length > 0) {
			this.emit("refresh", { tickers: this.getTickers() });
		}

		if (missing.length > 0) {
			console.warn(
				`[tickers] Symbols not currently listed on Hyperliquid, skipping subscriptions: ${missing.join(", ")}`,
			);
		}
	}

	private async seedDefaults(overrideActive: boolean) {
		for (const ticker of DEFAULT_TICKERS) {
			try {
			await this.client.mutation(api.tickers.upsertTicker.upsertTicker, {
				ticker,
				overrideActive,
			});
			} catch (error) {
				console.warn(`Failed to seed ticker ${ticker.symbol}, continuing:`, error);
				// Don't crash on individual ticker failures - continue with others
			}
		}
	}

	private async loadTickers() {
		try {
		const rows = await this.client.query(api.tickers.listTickers.listTickers, {});
		for (const row of rows) {
			this.tickers.set(row.symbol, {
				symbol: row.symbol,
				hyperliquidSymbol: row.hyperliquidSymbol,
				displayName: row.displayName,
				defaultActive:
					DEFAULT_TICKERS.find((ticker) => ticker.symbol === row.symbol)?.defaultActive ?? row.active,
				allowTrading: row.allowTrading,
				subscriptions: row.subscriptions,
				aliases: row.aliases ?? undefined,
				tags: row.tags ?? undefined,
				metadata: row.metadata ?? undefined,
				active: row.active,
				listed: row.listed,
				resolvedSymbol: row.resolvedSymbol,
				createdAt: row.createdAt,
				updatedAt: row.updatedAt,
			});
			}
		} catch (error) {
			console.warn("Failed to load tickers from Convex, using defaults:", error);
			// Fallback to default tickers if Convex query fails
			for (const ticker of DEFAULT_TICKERS) {
				this.tickers.set(ticker.symbol, {
					...ticker,
					active: ticker.defaultActive,
					listed: true, // Assume listed if we can't verify
					resolvedSymbol: ticker.hyperliquidSymbol,
					createdAt: Date.now(),
					updatedAt: Date.now(),
				});
			}
		}
	}
}
