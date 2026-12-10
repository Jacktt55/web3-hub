/**
 * DeFi yield + impermanent loss math — pure, client-side, no network.
 *
 * Two position models:
 * - LP (constant-product AMM, 50/50): the deposit is split equally
 *   between two tokens. When the volatile token's price moves by a
 *   factor r, HODL = D·(1+r)/2 and the LP position = D·√r, so the
 *   impermanent loss is IL = 2√r/(1+r) − 1.
 * - Single-asset (lending / staking / vault): the deposit is one
 *   token, so a price move scales the position and HODL equally —
 *   there is no AMM impermanent loss, only yield on top.
 */

export type HorizonKey = '7D' | '30D' | '90D' | '1Y';

export const HORIZONS: readonly {
  key: HorizonKey;
  label: string;
  days: number;
}[] = [
  { key: '7D', label: '7D', days: 7 },
  { key: '30D', label: '30D', days: 30 },
  { key: '90D', label: '90D', days: 90 },
  { key: '1Y', label: '1Y', days: 365 },
];

export const DEPOSIT_PRESETS: readonly number[] = [500, 1000, 5000, 10000];

export const PRICE_CHANGE_MIN = -75;
export const PRICE_CHANGE_MAX = 200;

const STABLE_SYMBOLS = new Set([
  'USDT',
  'USDC',
  'DAI',
  'FRAX',
  'USDE',
  'TUSD',
  'USDP',
  'GUSD',
  'LUSD',
  'SUSD',
  'BUSD',
  'USD0',
  'CRVUSD',
  'PYUSD',
  'FDUSD',
  'USDD',
]);

/** Split a "A-B" / "A" pair into token symbols. */
export function pairTokens(pair: string): string[] {
  return pair
    .split(/[-/]/)
    .map((t) => t.trim().toUpperCase())
    .filter((t) => t.length > 0);
}

/** True when every token in the pair is a stablecoin. */
export function isStablePair(pair: string): boolean {
  const tokens = pairTokens(pair);
  return tokens.length > 0 && tokens.every((t) => STABLE_SYMBOLS.has(t));
}

/**
 * Constant-product AMM impermanent loss for a 50/50 pool.
 * r = price ratio of the volatile token vs the other side (new/old).
 * Returns a fraction ≤ 0 (0 when r = 1).
 */
export function impermanentLossPct(r: number): number {
  if (!(r > 0) || !Number.isFinite(r)) return 0;
  return (2 * Math.sqrt(r)) / (1 + r) - 1;
}

export interface SimulationInput {
  depositUsd: number;
  apyPct: number;
  horizonDays: number;
  /** Price change of the volatile token, in percent (-75..+200). */
  priceChangePct: number;
  /** LP pool (constant-product AMM) vs single-asset pool. */
  isLp: boolean;
  /** Stablecoin pair — price change is locked at 0%. */
  isStable: boolean;
}

export interface SimulationResult {
  /** APY yield, simple interest over the horizon. */
  yieldSimpleUsd: number;
  /** APY yield, compounded over the horizon. */
  yieldCompoundedUsd: number;
  /** Impermanent loss as a fraction of HODL value (≤ 0). */
  ilPct: number;
  /** Impermanent loss in USD vs simply holding (≤ 0). */
  ilUsd: number;
  /** Position value before yield (LP value after the price move). */
  lpValueUsd: number;
  /** Value of simply holding the original 50/50 split. */
  hodlValueUsd: number;
  /** Net position value = LP value + compounded yield. */
  netValueUsd: number;
  /** Net value minus HODL value (green when ≥ 0). */
  deltaUsd: number;
  deltaPct: number;
}

export function simulateYield(input: SimulationInput): SimulationResult {
  const { depositUsd, apyPct, horizonDays, priceChangePct, isLp, isStable } =
    input;
  const t = Math.max(0, horizonDays) / 365;
  const apy = apyPct / 100;
  const yieldSimpleUsd = depositUsd * apy * t;
  const yieldCompoundedUsd = depositUsd * (Math.pow(1 + apy, t) - 1);
  const r = isStable ? 1 : 1 + priceChangePct / 100;

  let ilPct = 0;
  let lpValueUsd: number;
  let hodlValueUsd: number;
  if (!isLp) {
    // Single-asset position: the price move scales the position and
    // HODL equally, so there is no AMM impermanent loss.
    const factor = isStable ? 1 : r;
    lpValueUsd = depositUsd * factor;
    hodlValueUsd = depositUsd * factor;
  } else {
    ilPct = impermanentLossPct(r);
    hodlValueUsd = (depositUsd * (1 + r)) / 2;
    lpValueUsd = depositUsd * Math.sqrt(r);
  }

  const ilUsd = lpValueUsd - hodlValueUsd;
  const netValueUsd = lpValueUsd + yieldCompoundedUsd;
  const deltaUsd = netValueUsd - hodlValueUsd;
  const deltaPct = hodlValueUsd > 0 ? deltaUsd / hodlValueUsd : 0;
  return {
    yieldSimpleUsd,
    yieldCompoundedUsd,
    ilPct,
    ilUsd,
    lpValueUsd,
    hodlValueUsd,
    netValueUsd,
    deltaUsd,
    deltaPct,
  };
}
