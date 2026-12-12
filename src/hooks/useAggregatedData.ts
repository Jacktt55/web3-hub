import { useCallback, useEffect, useRef, useState } from 'react';
import type { Address, ChainId, TokenApproval } from '../types';
import {
  fetchLiveApprovals,
  fetchNativeBalances,
  fetchTokenBalances,
  type LiveApprovalsResult,
  type TokenBalance,
} from '../lib/live';
import type { ResolvedWallet } from '../lib/watchlist';

/**
 * Aggregated multi-wallet reads for "All Tracked Wallets" mode.
 *
 * Rate-limit protection: wallets are read in batches of at most 2
 * concurrently (Promise.allSettled per batch), and each wallet's
 * result is kept in a short in-memory cache (30s TTL) so a label
 * rename or effect re-run does not re-fire a full RPC storm. One
 * slow / failing wallet never blocks the others, and a failed/empty
 * wallet is listed in `failed` instead of blanking the view.
 * Native + ERC-20 balances are summed per canonical holding key,
 * with per-wallet attribution (which wallet holds what); approvals
 * are unioned with the owning wallet attached to each row. Polls
 * every 60s, same cadence as useLiveData.
 */

/** Max wallets read concurrently — public RPCs 429 fast when hammered. */
const WALLET_CONCURRENCY = 2;
/** Short per-wallet memory cache so re-renders don't re-fire RPC reads. */
const WALLET_CACHE_TTL_MS = 30_000;

interface PerWalletRead {
  native: { chain: ChainId; balance: bigint }[];
  tokens: TokenBalance[];
  approvals: LiveApprovalsResult;
}

/** address (lowercase) → last successful read + fetch time. */
const walletReadCache = new Map<string, { at: number; read: PerWalletRead }>();

async function readWallet(
  w: ResolvedWallet,
  force = false,
): Promise<PerWalletRead> {
  const key = w.address.toLowerCase();
  const cached = walletReadCache.get(key);
  if (!force && cached && Date.now() - cached.at < WALLET_CACHE_TTL_MS) {
    return cached.read;
  }
  const [native, tokens, approvals] = await Promise.all([
    fetchNativeBalances(w.address),
    fetchTokenBalances(w.address),
    fetchLiveApprovals(w.address),
  ]);
  const read: PerWalletRead = { native, tokens, approvals };
  walletReadCache.set(key, { at: Date.now(), read });
  return read;
}

/**
 * Canonical holding identity — the ONLY dedupe key. A native asset
 * is its chain (`ethereum:native`); an ERC-20 is its chain plus its
 * lowercase contract address (`bsc:0x55d3…`). Symbol is never part
 * of the key, so a spoofed/scam token with an identical symbol
 * (e.g. fake "USDT") can never merge into the legitimate holding.
 */
export function canonicalHoldingKey(
  chain: ChainId,
  isNative: boolean,
  contractAddress?: string | null,
  fallbackSymbol?: string,
): string {
  if (isNative) return `${chain}:native`;
  const contract = (contractAddress ?? '').toLowerCase();
  if (contract !== '') return `${chain}:${contract}`;
  // Defensive fallback for a token read with no contract address —
  // keyed by symbol so it still dedupes instead of colliding.
  return `${chain}:symbol:${(fallbackSymbol ?? '').toLowerCase()}`;
}

/** One wallet's share of a merged holding. */
export interface WalletBreakdownEntry {
  walletAddress: Address;
  walletLabel: string;
  balance: bigint;
}

export interface AggregatedNative {
  /** Canonical key: `${chain}:native`. */
  key: string;
  chain: ChainId;
  /** Native assets have no contract. */
  contractAddress: null;
  isNative: true;
  balance: bigint;
  walletBreakdown: WalletBreakdownEntry[];
}

export interface AggregatedToken {
  /** Canonical key: `${chain}:${contractAddress}` (lowercase). */
  key: string;
  token: string;
  /** ERC-20 contract address (lowercase in the key, checksummed here). */
  contractAddress: string;
  decimals: number;
  chain: ChainId;
  isNative: false;
  balance: bigint;
  walletBreakdown: WalletBreakdownEntry[];
}

export interface AggregatedApproval extends TokenApproval {
  walletAddress: Address;
  walletLabel: string;
}

export interface AggregatedData {
  /** Summed native balances; null while the first read is pending. */
  native: AggregatedNative[] | null;
  /** Summed ERC-20 balances; null while the first read is pending. */
  tokens: AggregatedToken[] | null;
  /** Union of approvals across wallets; null while pending. */
  approvals: AggregatedApproval[] | null;
  /** True while any wallet read is in flight. */
  loading: boolean;
  /** Wallets whose reads failed entirely this round. */
  failed: { address: Address; label: string }[];
  /**
   * Re-read every wallet now, bypassing the 30s cache — used after
   * a confirmed revoke so the allowances union reflects it at once.
   */
  refresh: () => void;
}

const EMPTY: Omit<AggregatedData, 'refresh'> = {
  native: null,
  tokens: null,
  approvals: null,
  loading: false,
  failed: [],
};

export function useAggregatedData(
  wallets: readonly ResolvedWallet[],
  enabled: boolean,
): AggregatedData {
  const [data, setData] =
    useState<Omit<AggregatedData, 'refresh'>>(EMPTY);
  const refreshRef = useRef<() => void>(() => {});
  const refresh = useCallback(() => {
    refreshRef.current();
  }, []);
  /**
   * Last published approvals union. A refresh whose approvals read
   * was incomplete for ANY wallet must not publish a partial union
   * (it would undercount and could falsely claim a wallet is clean)
   * — the previous union is kept instead, and the failing wallet is
   * listed in `failed`.
   */
  const prevApprovalsRef = useRef<AggregatedApproval[] | null>(null);
  // String key so the effect only re-runs when the wallet SET changes,
  // not on every render (the array identity changes each render).
  const walletsKey = wallets
    .map((w) => `${w.address.toLowerCase()}:${w.label}`)
    .join('|');

  useEffect(() => {
    if (!enabled || wallets.length === 0) {
      refreshRef.current = () => {};
      prevApprovalsRef.current = null;
      setData(EMPTY);
      return;
    }
    // New wallet set — drop the previous union so a stale list from
    // a different wallet set is never shown for these wallets.
    prevApprovalsRef.current = null;
    let cancelled = false;
    // Snapshot the list for this effect run.
    const list: ResolvedWallet[] = wallets.map((w) => ({ ...w }));

    async function refresh(force = false): Promise<void> {
      setData((d) => ({ ...d, loading: true }));
      // Batched concurrency: at most WALLET_CONCURRENCY wallets in
      // flight at once, so public RPC endpoints never see the full
      // watchlist hammer them in one burst (429 protection).
      const perWallet: PromiseSettledResult<PerWalletRead>[] = [];
      for (let i = 0; i < list.length; i += WALLET_CONCURRENCY) {
        if (cancelled) return;
        const chunk = await Promise.allSettled(
          list
            .slice(i, i + WALLET_CONCURRENCY)
            .map((w) => readWallet(w, force)),
        );
        perWallet.push(...chunk);
      }

      if (cancelled) return;
      const failed: { address: Address; label: string }[] = [];
      const nativeMap = new Map<
        ChainId,
        { balance: bigint; walletBreakdown: WalletBreakdownEntry[] }
      >();
      const tokenMap = new Map<
        string,
        {
          token: string;
          contractAddress: string;
          decimals: number;
          chain: ChainId;
          balance: bigint;
          walletBreakdown: WalletBreakdownEntry[];
        }
      >();
      const approvals: AggregatedApproval[] = [];
      let approvalsComplete = true;

      for (let i = 0; i < perWallet.length; i++) {
        const r = perWallet[i];
        const wallet = list[i];
        if (r.status === 'rejected') {
          failed.push({ address: wallet.address, label: wallet.label });
          approvalsComplete = false;
          continue;
        }
        const {
          native,
          tokens,
          approvals: walletApprovalsResult,
        } = r.value;
        // An incomplete approvals read for this wallet must not
        // contribute a partial list to the union — the wallet is
        // reported as failed and its approvals are excluded from
        // this round (the previous union is kept below).
        if (!walletApprovalsResult.complete) {
          failed.push({ address: wallet.address, label: wallet.label });
          approvalsComplete = false;
        }
        const walletApprovals = walletApprovalsResult.complete
          ? walletApprovalsResult.approvals
          : [];
        for (const n of native) {
          if (n.balance === 0n) continue;
          const slot = nativeMap.get(n.chain) ?? {
            balance: 0n,
            walletBreakdown: [],
          };
          slot.balance += n.balance;
          slot.walletBreakdown.push({
            walletAddress: wallet.address,
            walletLabel: wallet.label,
            balance: n.balance,
          });
          nativeMap.set(n.chain, slot);
        }
        for (const t of tokens) {
          if (t.balance === 0n) continue;
          const key = canonicalHoldingKey(
            t.chain,
            false,
            t.tokenAddress,
            t.token,
          );
          const slot = tokenMap.get(key) ?? {
            token: t.token,
            contractAddress: t.tokenAddress,
            decimals: t.decimals,
            chain: t.chain,
            balance: 0n,
            walletBreakdown: [],
          };
          slot.balance += t.balance;
          slot.walletBreakdown.push({
            walletAddress: wallet.address,
            walletLabel: wallet.label,
            balance: t.balance,
          });
          tokenMap.set(key, slot);
        }
        for (const a of walletApprovals) {
          approvals.push({
            ...a,
            id: `${a.id}-${wallet.address.slice(2, 8).toLowerCase()}`,
            walletAddress: wallet.address,
            walletLabel: wallet.label,
          });
        }
      }

      // Publish the fresh union only when every wallet's approvals
      // read completed; otherwise keep the previous union so the KPI
      // card and the Allowances tab never disagree on a partial read.
      const nextApprovals = approvalsComplete
        ? approvals
        : prevApprovalsRef.current;
      prevApprovalsRef.current = nextApprovals;

      setData({
        native: [...nativeMap.entries()].map(([chain, v]) => ({
          key: canonicalHoldingKey(chain, true),
          chain,
          contractAddress: null,
          isNative: true as const,
          balance: v.balance,
          walletBreakdown: v.walletBreakdown,
        })),
        tokens: [...tokenMap.entries()].map(([key, v]) => ({
          key,
          token: v.token,
          contractAddress: v.contractAddress,
          decimals: v.decimals,
          chain: v.chain,
          isNative: false as const,
          balance: v.balance,
          walletBreakdown: v.walletBreakdown,
        })),
        approvals: nextApprovals,
        loading: false,
        failed,
      });
    }

    refreshRef.current = () => void refresh(true);
    void refresh();
    const timer = window.setInterval(() => void refresh(), 60000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [walletsKey, enabled]);

  return { ...data, refresh };
}
