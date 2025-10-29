import { config } from "./config";

const META_REQUEST = { type: "metaAndAssetCtxs" } as const;

type MetaResponse = [
  {
    universe: Array<{
      name: string;
    }>;
  },
  unknown,
];

const SYMBOL_ALIASES: Record<string, string[]> = {
	HYPERLIQUID: ["HYPE"],
	HYPERLIQUID_TOKEN: ["HYPE"],
	HL: ["HYPE"],
	HPOS: ["HPOS"],
	SOLANA: ["SOL"],
	SOLPERP: ["SOL"],
	BNBCHAIN: ["BNB"],
	CHAINLINK: ["LINK"],
	"Z-CASH": ["ZEC"],
	ZCASH: ["ZEC"],
};

export async function fetchPerpUniverse(): Promise<Set<string>> {
  try {
    const response = await fetch(`${config.hyperliquidRestUrl}/info`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(META_REQUEST),
    });

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }

    const data = (await response.json()) as MetaResponse;
    const [meta] = data;
    const names = meta?.universe?.map((entry) => entry.name) ?? [];
    return new Set(names);
  } catch (error) {
    console.warn("Failed to fetch Hyperliquid universe; proceeding without filtering", error);
    return new Set();
  }
}

export async function resolveSubscribedCoins(desiredCoins: string[]): Promise<string[]> {
  const universe = await fetchPerpUniverse();
  const normalized = Array.from(
    new Set(
      desiredCoins
        .map((coin) => coin.trim().toUpperCase())
        .filter((coin) => coin.length > 0),
    ),
  );

  if (normalized.length === 0) {
    return [];
  }

  if (universe.size === 0) {
    console.warn(
      "[hyperliquid] failed to fetch perp universe; subscribing using requested symbols without validation",
    );
    return normalized;
  }

  const resolved: string[] = [];
  const missing: string[] = [];
  const substituted: string[] = [];

  for (const coin of normalized) {
    if (universe.has(coin)) {
      resolved.push(coin);
      continue;
    }

    const aliases = SYMBOL_ALIASES[coin] ?? [];
    const aliasMatch = aliases.find((alias) => universe.has(alias));
    if (aliasMatch) {
      substituted.push(`${coin}→${aliasMatch}`);
      if (!resolved.includes(aliasMatch)) {
        resolved.push(aliasMatch);
      }
      continue;
    }

    missing.push(coin);
  }

  if (substituted.length > 0) {
    console.info(`[hyperliquid] applied symbol aliases: ${substituted.join(", ")}`);
  }

  if (missing.length > 0) {
    console.warn(
      `[hyperliquid] symbols not listed on current perp universe, skipping: ${missing.join(
        ", ",
      )}`,
    );
  }

  return resolved.length > 0 ? resolved : normalized;
}
