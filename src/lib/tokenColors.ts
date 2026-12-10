/**
 * Shared token brand colors — single source of truth for every place a
 * token needs a color (Overview allocation bar, Holdings dots, portfolio
 * avatar). Keyed by token symbol so the bar and the dots can never drift
 * apart; unknown symbols fall back to the chain color (or the accent).
 *
 * Chain colors in src/data/tokens.ts stay authoritative for CHAIN dots
 * (gas rows, chain pills); this map is for TOKEN identity.
 */
export const TOKEN_COLORS: Readonly<Record<string, string>> = {
  ETH: '#627EEA',
  WETH: '#8B5CF6',
  USDT: '#10B981',
  BNB: '#F0B90B',
  USDC: '#2775CA',
  POL: '#8247E5',
  SOL: '#9945FF',
  BTC: '#F7931A',
  ARB: '#28A0F0',
} as const;

/** Brand color for a token symbol, with a chain-color fallback. */
export function tokenColor(symbol: string, fallback = '#38BDF8'): string {
  return TOKEN_COLORS[symbol.toUpperCase()] ?? fallback;
}
