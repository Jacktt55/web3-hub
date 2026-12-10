/**
 * Token price history via the free DefiLlama coins chart API
 * (no key, 5-minute localStorage cache so reopening the inspector
 * or switching timeframes does not spam it).
 *
 * Endpoint (verified live 2026-12-10):
 *   GET https://coins.llama.fi/chart/{coinKey}?start={unix}&span={n}&period={p}
 *   → { coins: { "{coinKey}": { prices: [{ timestamp, price }] } } }
 * Timestamps are unix seconds; period values are 1m/5m/15m/30m/
 * 1h/2h/4h/6h/12h/1d/2d/3d/1w/2w/3w/1M/2M/3M/6M/12M.
 *
 * Coin keys: native tokens map to `coingecko:<id>` (POL uses
 * `polygon-ecosystem-token` — the legacy `matic-network` id is no
 * longer served, see src/lib/live.ts); ERC-20s map to
 * `{llamaChainSlug}:{contractAddress}`.
 */
import { cachedFetchJson } from './cache';
import type { Address, ChainId } from '../types';

export type ChartRange = '24H' | '7D' | '30D';

/** One history point; timestamp is milliseconds (JS Date). */
export interface ChartPoint {
  timestamp: number;
  price: number;
}

/** Native symbol → CoinGecko id used by the DefiLlama coins API. */
const NATIVE_COINGECKO_ID: Record<string, string> = {
  ETH: 'ethereum',
  BNB: 'binancecoin',
  POL: 'polygon-ecosystem-token',
  SOL: 'solana',
  BTC: 'bitcoin',
};

/** App chain id → DefiLlama coins-API chain slug. */
const LLAMA_CHAIN_SLUG: Record<ChainId, string> = {
  ethereum: 'ethereum',
  bsc: 'bsc',
  base: 'base',
  arbitrum: 'arbitrum',
  polygon: 'polygon',
  solana: 'solana',
  bitcoin: 'bitcoin',
};

export interface CoinKeyInput {
  symbol: string;
  chain: ChainId;
  isNative: boolean;
  contract?: Address;
}

/**
 * DefiLlama coin key for a portfolio row, or null when the token
 * cannot be addressed (unknown native symbol and no contract).
 * WETH keeps its contract key — it is an ERC-20, and
 * `ethereum:0xc02a…` prices identically to `coingecko:ethereum`.
 */
export function coinKeyForToken(input: CoinKeyInput): string | null {
  if (input.isNative) {
    const id = NATIVE_COINGECKO_ID[input.symbol];
    return id ? `coingecko:${id}` : null;
  }
  if (input.contract) {
    return `${LLAMA_CHAIN_SLUG[input.chain]}:${input.contract.toLowerCase()}`;
  }
  const id = NATIVE_COINGECKO_ID[input.symbol];
  return id ? `coingecko:${id}` : null;
}

/** Sampling per timeframe: window length, point count, spacing. */
export const CHART_RANGE_PARAMS: Record<
  ChartRange,
  { startOffsetSec: number; span: number; period: string }
> = {
  '24H': { startOffsetSec: 86_400, span: 48, period: '30m' },
  '7D': { startOffsetSec: 7 * 86_400, span: 42, period: '4h' },
  '30D': { startOffsetSec: 30 * 86_400, span: 60, period: '12h' },
};

interface LlamaChartResponse {
  coins?: Record<string, { prices?: unknown }>;
}

/** Fetch one token's history. Throws on empty/invalid data (the caller falls back). */
export async function fetchTokenChart(
  coinKey: string,
  range: ChartRange,
): Promise<ChartPoint[]> {
  const { startOffsetSec, span, period } = CHART_RANGE_PARAMS[range];
  const start = Math.floor(Date.now() / 1000) - startOffsetSec;
  const url = `https://coins.llama.fi/chart/${coinKey}?start=${start}&span=${span}&period=${period}`;
  const json = await cachedFetchJson<LlamaChartResponse>(
    `web3hub-cache-llama-chart-${coinKey}-${range}`,
    url,
    5 * 60_000,
    10_000,
  );
  const raw = json.coins?.[coinKey]?.prices;
  if (!Array.isArray(raw)) throw new Error('DefiLlama chart empty');
  const points: ChartPoint[] = [];
  for (const entry of raw) {
    const row = entry as { timestamp?: unknown; price?: unknown };
    if (
      typeof row.timestamp === 'number' &&
      typeof row.price === 'number' &&
      Number.isFinite(row.timestamp) &&
      Number.isFinite(row.price) &&
      row.price > 0
    ) {
      points.push({ timestamp: row.timestamp * 1000, price: row.price });
    }
  }
  points.sort((a, b) => a.timestamp - b.timestamp);
  if (points.length < 2) throw new Error('DefiLlama chart empty');
  return points;
}
