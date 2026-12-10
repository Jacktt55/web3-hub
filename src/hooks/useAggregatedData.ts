import { useEffect, useRef, useState } from 'react';
import type { Address, ChainId, TokenApproval } from '../types';
import {
  fetchLiveApprovals,
  fetchNativeBalances,
  fetchTokenBalances,
} from '../lib/live';
import type { ResolvedWallet } from '../lib/watchlist';

/**
 * Aggregated multi-wallet reads for "All Wallets" mode.
 *
 * Each wallet is fetched independently with Promise.allSettled, so one
 * slow / failing RPC never blocks the others. Native + ERC-20 balances
 * are summed per chain / token, with per-wallet attribution (which
 * wallet holds what); approvals are unioned with the owning wallet
 * attached to each row. Polls every 60s, same cadence as useLiveData.
 */

export interface AggregatedHolder {
  address: Address;
  label: string;
  balance: bigint;
}

export interface AggregatedNative {
  chain: ChainId;
  balance: bigint;
  holders: AggregatedHolder[];
}

export interface AggregatedToken {
  token: string;
  tokenAddress: string;
  decimals: number;
  chain: ChainId;
  balance: bigint;
  holders: AggregatedHolder[];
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
}

const EMPTY: AggregatedData = {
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
  const [data, setData] = useState<AggregatedData>(EMPTY);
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

    async function refresh(): Promise<void> {
      setData((d) => ({ ...d, loading: true }));
      const perWallet = await Promise.allSettled(
        list.map(async (w) => {
          const [native, tokens, approvals] = await Promise.all([
            fetchNativeBalances(w.address),
            fetchTokenBalances(w.address),
            fetchLiveApprovals(w.address),
          ]);
          return { wallet: w, native, tokens, approvals };
        }),
      );

      if (cancelled) return;
      const failed: { address: Address; label: string }[] = [];
      const nativeMap = new Map<
        ChainId,
        { balance: bigint; holders: AggregatedHolder[] }
      >();
      const tokenMap = new Map<
        string,
        {
          token: string;
          tokenAddress: string;
          decimals: number;
          chain: ChainId;
          balance: bigint;
          holders: AggregatedHolder[];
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
            holders: [],
          };
          slot.balance += n.balance;
          slot.holders.push({
            address: wallet.address,
            label: wallet.label,
            balance: n.balance,
          });
          nativeMap.set(n.chain, slot);
        }
        for (const t of tokens) {
          if (t.balance === 0n) continue;
          const key = `${t.token}-${t.chain}`;
          const slot = tokenMap.get(key) ?? {
            token: t.token,
            tokenAddress: t.tokenAddress,
            decimals: t.decimals,
            chain: t.chain,
            balance: 0n,
            holders: [],
          };
          slot.balance += t.balance;
          slot.holders.push({
            address: wallet.address,
            label: wallet.label,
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
          chain,
          balance: v.balance,
          holders: v.holders,
        })),
        tokens: [...tokenMap.values()],
        approvals: nextApprovals,
        loading: false,
        failed,
      });
    }

    void refresh();
    const timer = window.setInterval(() => void refresh(), 60000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [walletsKey, enabled]);

  return data;
}
