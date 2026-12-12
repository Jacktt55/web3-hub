import type { LiveTokenTransfer, LiveTx } from '../types';
import {
  formatTokenAmount,
  shortenAddress,
  tokenAmountNumber,
} from './format';
import { translateStored } from '../i18n/translations';

/**
 * Honest value display for one live Activity row.
 *
 * Rules (user-approved plan):
 * - ERC-20 movements show amount + symbol; a fiat value is added
 *   only when the app already knows the token's price (the live
 *   price map) — prices are never invented.
 * - Swaps show both sides when the legs are clear; complex
 *   multi-hop movements are summarized, never fabricated.
 * - Approvals show the allowance + token symbol; revokes show the
 *   token. Unknown symbol/decimals degrade to the truncated
 *   contract address instead of a guessed symbol or a raw
 *   base-unit integer.
 * - Zero shows no "+" sign; "—" only when nothing moved at all.
 * - When the explorer says a token moved but its amount could
 *   not be loaded (`tokenDataMissing`), the row says so instead
 *   of masquerading as a no-value transaction.
 */

const UNLIMITED_THRESHOLD = 2n ** 255n;

interface Leg {
  /** Signed display text, e.g. "+1,250 USDC" or "−0.02 ETH". */
  text: string;
  direction: 'in' | 'out' | 'self';
  /** USD value when the app knows the price, else null. */
  usd: number | null;
}

function priceFor(
  symbol: string | null,
  prices: Record<string, number> | null,
): number | null {
  if (!symbol || !prices) return null;
  const direct = prices[symbol] ?? prices[symbol.toUpperCase()];
  if (direct !== undefined) return direct;
  // WETH is ETH wrapped 1:1 by contract; the app's ETH price is
  // the token's price, not an estimate.
  if (symbol.toUpperCase() === 'WETH') return prices['ETH'] ?? null;
  return null;
}

function signFor(direction: 'in' | 'out' | 'self'): string {
  return direction === 'in' ? '+' : direction === 'out' ? '−' : '';
}

function tokenLeg(
  t: LiveTokenTransfer,
  prices: Record<string, number> | null,
): Leg {
  const sign = signFor(t.direction);
  const label = t.symbol ?? t.name ?? shortenAddress(t.contractAddress);
  if (t.tokenType === 'ERC-721' || t.tokenType === 'ERC-1155') {
    const id = t.tokenId ? ` #${t.tokenId}` : '';
    const count =
      t.tokenType === 'ERC-1155' && t.amountRaw !== 1n
        ? `${t.amountRaw.toString()} × `
        : '';
    return { text: `${sign}${count}${label}${id}`, direction: t.direction, usd: null };
  }
  const amount = formatTokenAmount(t.amountRaw, t.decimals);
  if (amount === null) {
    // Decimals unknown: a raw base-unit integer would mislead.
    return { text: `${sign}${label}`, direction: t.direction, usd: null };
  }
  const numeric = tokenAmountNumber(t.amountRaw, t.decimals);
  const price = priceFor(t.symbol, prices);
  return {
    text: `${sign}${amount} ${label}`,
    direction: t.direction,
    usd: numeric !== null && price !== null ? numeric * price : null,
  };
}

function nativeLeg(
  tx: LiveTx,
  nativeSymbol: string,
  prices: Record<string, number> | null,
): Leg | null {
  if (tx.valueWei === 0n) return null;
  const amount = formatTokenAmount(tx.valueWei, 18) ?? '0';
  const numeric = tokenAmountNumber(tx.valueWei, 18);
  const price = priceFor(nativeSymbol, prices);
  return {
    text: `${signFor(tx.direction)}${amount} ${nativeSymbol}`,
    direction: tx.direction,
    usd: numeric !== null && price !== null ? numeric * price : null,
  };
}

function approvalLine(tx: LiveTx): string | null {
  const approval = tx.approval;
  if (!approval) return null;
  const label =
    approval.symbol ?? shortenAddress(approval.contractAddress);
  if (tx.kind === 'revoke') {
    return approval.amountRaw === null
      ? `Revoke all ${label}`
      : `Revoke ${label}`;
  }
  if (approval.amountRaw === null) return `Approve all ${label}`;
  if (approval.amountRaw >= UNLIMITED_THRESHOLD) {
    return `Approve unlimited ${label}`;
  }
  const amount = formatTokenAmount(approval.amountRaw, approval.decimals);
  return amount === null
    ? `Approve ${label}`
    : `Approve ${amount} ${label}`;
}

/**
 * The right-hand value text for an Activity row. `formatMoney`
 * converts a USD amount into the active display currency.
 */
export function buildActivityValue(
  tx: LiveTx,
  nativeSymbol: string,
  prices: Record<string, number> | null,
  formatMoney: (usd: number) => string,
): string {
  if (tx.kind === 'approve' || tx.kind === 'revoke') {
    const line = approvalLine(tx);
    if (line) return line;
  }

  const legs: Leg[] = tx.tokenTransfers.map((t) => tokenLeg(t, prices));
  const native = nativeLeg(tx, nativeSymbol, prices);
  if (native) {
    // Native value is one leg of the movement (swap input, mint
    // payment, plain transfer). Order: out-legs first for swaps.
    if (tx.kind === 'swap' && native.direction === 'out') {
      legs.unshift(native);
    } else {
      legs.push(native);
    }
  }
  if (legs.length === 0) {
    return tx.tokenDataMissing
      ? translateStored('lib.activity.tokenUnavailable')
      : '—';
  }
  // Some legs loaded but the token side is missing (e.g. a swap
  // whose native payment is known): show what is real and say
  // the rest could not be loaded.
  const missingSuffix = tx.tokenDataMissing
    ? translateStored('lib.activity.tokenUnavailableSuffix')
    : '';

  if (tx.kind === 'swap') {
    const outs = legs.filter((l) => l.direction === 'out');
    const ins = legs.filter((l) => l.direction === 'in');
    if (outs.length === 1 && ins.length === 1 && legs.length === 2) {
      return `${outs[0].text} → ${ins[0].text}${missingSuffix}`;
    }
    if (outs.length > 0 && ins.length > 0) {
      const extra = legs.length - 2;
      const summary = `${outs[0].text} → ${ins[0].text}`;
      return `${extra > 0 ? `${summary} · +${extra} more` : summary}${missingSuffix}`;
    }
    // One-sided swap data: show what actually moved.
  }

  if (legs.length === 1) {
    const leg = legs[0];
    const base =
      leg.usd !== null && leg.usd >= 0.01
        ? `${leg.text} · ${formatMoney(leg.usd)}`
        : leg.text;
    return `${base}${missingSuffix}`;
  }
  const shown = legs.slice(0, 2).map((l) => l.text);
  const extra = legs.length - shown.length;
  const base =
    extra > 0 ? `${shown.join(' · ')} · +${extra} more` : shown.join(' · ');
  return `${base}${missingSuffix}`;
}

/**
 * Plain asset/amount summary for Export Report rows. Real data
 * only; no fiat value is computed here (historical prices are not
 * available, and the export must not invent them).
 */
export function buildActivityExportAmount(
  tx: LiveTx,
  nativeSymbol: string,
): { asset: string; amount: string } {
  const parts: string[] = [];
  const assets: string[] = [];
  for (const t of tx.tokenTransfers) {
    const leg = tokenLeg(t, null);
    parts.push(leg.text);
    const label = t.symbol ?? t.name ?? shortenAddress(t.contractAddress);
    if (!assets.includes(label)) assets.push(label);
  }
  if (tx.valueWei > 0n) {
    const amount = formatTokenAmount(tx.valueWei, 18);
    if (amount !== null) {
      parts.push(`${signFor(tx.direction)}${amount} ${nativeSymbol}`);
      if (!assets.includes(nativeSymbol)) assets.push(nativeSymbol);
    }
  }
  if (parts.length === 0 && tx.approval) {
    const line = approvalLine(tx);
    if (line) parts.push(line);
    const label =
      tx.approval.symbol ?? shortenAddress(tx.approval.contractAddress);
    if (!assets.includes(label)) assets.push(label);
  }
  if (tx.tokenDataMissing) {
    // A token moved but its amount could not be loaded; the
    // export says so instead of leaving a silently empty amount.
    parts.push('token amount unavailable');
    if (assets.length === 0) assets.push('token');
  }
  return {
    asset: assets.join(', ') || nativeSymbol,
    amount: parts.join('; '),
  };
}
