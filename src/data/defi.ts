import type { YieldPool } from '../types';

/**
 * Seed DeFi pools — representative rates, Nov 2026.
 * Replace with a live yield API (e.g. DefiLlama) in phase 2.
 */
export const YIELD_POOLS: readonly YieldPool[] = [
  {
    id: 'aave-usdc-eth',
    protocol: 'Aave V3',
    pair: 'USDC',
    chain: 'ethereum',
    apy: 4.2,
    tvlUsd: 1_200_000_000,
    risk: 'low',
    category: 'lending',
  },
  {
    id: 'lido-steth',
    protocol: 'Lido',
    pair: 'stETH',
    chain: 'ethereum',
    apy: 3.1,
    tvlUsd: 14_000_000_000,
    risk: 'low',
    category: 'staking',
  },
  {
    id: 'venus-usdt-bsc',
    protocol: 'Venus',
    pair: 'USDT',
    chain: 'bsc',
    apy: 6.8,
    tvlUsd: 210_000_000,
    risk: 'low',
    category: 'lending',
  },
  {
    id: 'pancake-cake-bnb',
    protocol: 'PancakeSwap',
    pair: 'CAKE-BNB',
    chain: 'bsc',
    apy: 18.4,
    tvlUsd: 84_000_000,
    risk: 'medium',
    category: 'lp',
  },
  {
    id: 'aerodrome-weth-usdc',
    protocol: 'Aerodrome',
    pair: 'WETH-USDC',
    chain: 'base',
    apy: 22.1,
    tvlUsd: 46_000_000,
    risk: 'medium',
    category: 'lp',
  },
  {
    id: 'kamino-sol',
    protocol: 'Kamino',
    pair: 'SOL',
    chain: 'solana',
    apy: 7.9,
    tvlUsd: 890_000_000,
    risk: 'low',
    category: 'lending',
  },
  {
    id: 'gmx-glp-arb',
    protocol: 'GMX',
    pair: 'GLP',
    chain: 'arbitrum',
    apy: 12.6,
    tvlUsd: 320_000_000,
    risk: 'medium',
    category: 'vault',
  },
  {
    id: 'quickswap-matic-usdc',
    protocol: 'QuickSwap',
    pair: 'MATIC-USDC',
    chain: 'polygon',
    apy: 9.3,
    tvlUsd: 38_000_000,
    risk: 'high',
    category: 'lp',
  },
] as const;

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
 * seed data is thin), fall back to the best non-high-risk pool so the
 * card still shows something honest instead of an outlier.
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
  const list =
    verified.length > 0
      ? verified
      : pools.filter((p) => p.risk !== 'high');
  return [...list].sort((a, b) => b.apy - a.apy)[0];
}
