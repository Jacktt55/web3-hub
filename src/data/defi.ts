import type { YieldPool } from '../types';

export function bestApy(
  pools: readonly YieldPool[],
): YieldPool | undefined {
  return [...pools].sort((a, b) => b.apy - a.apy)[0];
}

/**
 * Verified, high-TVL pools only — the Overview KPI card must never
 * showcase an extreme outlier APY from a thin or risky pool.
 * A pool qualifies when its TVL is >= $10M, its APY is <= 200%, and
 * its APY-derived risk is not high. When no pool qualifies (e.g. all
 * live data is thin), fall back to the best non-high-risk pool; if
 * even that is empty, fall back to the highest-TVL pool (the most
 * trustworthy signal — never a thin outlier) with its risk shown
 * honestly in the card subtitle. Returns undefined only when the
 * pool list itself is empty.
 */
const VERIFIED_TVL_MIN_USD = 10_000_000;
const VERIFIED_APY_MAX_PCT = 200;

export function bestVerifiedApy(
  pools: readonly YieldPool[],
): YieldPool | undefined {
  const verified = pools.filter(
    (p) =>
      p.tvlUsd >= VERIFIED_TVL_MIN_USD &&
      p.apy <= VERIFIED_APY_MAX_PCT &&
      p.risk !== 'high',
  );
  if (verified.length > 0) {
    return [...verified].sort((a, b) => b.apy - a.apy)[0];
  }
  const nonHighRisk = pools.filter((p) => p.risk !== 'high');
  if (nonHighRisk.length > 0) {
    return [...nonHighRisk].sort((a, b) => b.apy - a.apy)[0];
  }
  if (pools.length > 0) {
    return [...pools].sort((a, b) => b.tvlUsd - a.tvlUsd)[0];
  }
  return undefined;
}
