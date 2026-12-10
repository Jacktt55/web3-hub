import { useEffect, useState } from 'react';
import {
  CHART_RANGE_PARAMS,
  fetchTokenChart,
  type ChartPoint,
  type ChartRange,
} from '../lib/tokenChart';
import { buildDeterministicSeries } from '../lib/series';

export type TokenChartStatus = 'loading' | 'live' | 'fallback' | 'empty';

export interface TokenChartData {
  status: TokenChartStatus;
  points: ChartPoint[];
}

/**
 * Fallback curve shape per timeframe — the same drift/wobble the
 * portfolio sparkline uses, so the two illustrative curves agree.
 */
const FALLBACK_DRIFT: Record<ChartRange, number> = {
  '24H': 1,
  '7D': 2.4,
  '30D': 5,
};
const FALLBACK_WOBBLE: Record<ChartRange, number> = {
  '24H': 0.35,
  '7D': 0.8,
  '30D': 1.6,
};

/**
 * Price history for one token. Tries the live DefiLlama chart; on
 * failure or an empty response (unindexed token) it falls back to
 * the deterministic illustrative series anchored on the live price
 * and 24h change — and the caller must label that fallback honestly,
 * because it is extrapolated, not fetched history.
 */
export function useTokenChart(
  coinKey: string | null,
  range: ChartRange,
  currentPrice?: number,
  change24h?: number,
): TokenChartData {
  const [data, setData] = useState<TokenChartData>({
    status: 'loading',
    points: [],
  });

  useEffect(() => {
    let cancelled = false;
    if (
      !coinKey ||
      currentPrice === undefined ||
      !Number.isFinite(currentPrice) ||
      currentPrice <= 0
    ) {
      setData({ status: 'empty', points: [] });
      return;
    }
    const { startOffsetSec, span } = CHART_RANGE_PARAMS[range];
    const seed =
      Math.round(currentPrice * 100) +
      coinKey.length * 7919 +
      range.length;
    const buildFallback = (): ChartPoint[] => {
      const values = buildDeterministicSeries(
        currentPrice,
        change24h ?? 0,
        span,
        FALLBACK_DRIFT[range],
        FALLBACK_WOBBLE[range],
        seed,
      );
      const now = Date.now();
      const startMs = now - startOffsetSec * 1000;
      return values.map((price, i) => ({
        timestamp:
          values.length > 1
            ? startMs + (i / (values.length - 1)) * (now - startMs)
            : now,
        price,
      }));
    };
    fetchTokenChart(coinKey, range)
      .then((points) => {
        if (!cancelled) setData({ status: 'live', points });
      })
      .catch(() => {
        if (!cancelled) setData({ status: 'fallback', points: buildFallback() });
      });
    return () => {
      cancelled = true;
    };
  }, [coinKey, range, currentPrice, change24h]);

  return data;
}
