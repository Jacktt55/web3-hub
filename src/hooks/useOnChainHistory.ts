import { useEffect, useState } from 'react';
import {
  fetchWalletActivity,
  fetchWalletNfts,
  type ActivityResult,
  type NftResult,
  type WalletRef,
} from '../lib/blockscout';

export interface HistoryState<T> {
  /** Null until the first fetch for the current wallet set settles. */
  data: T | null;
  loading: boolean;
}

/**
 * Live activity for the active wallet set. Fetches only while
 * `enabled` (the Activity view, Export modal, or token drawer is
 * open) so idle visitors never burn explorer rate limits. No
 * polling — one fetch per wallet-set change, 60s cache underneath.
 */
export function useWalletActivity(
  wallets: readonly WalletRef[],
  enabled: boolean,
): HistoryState<ActivityResult> {
  const [state, setState] = useState<HistoryState<ActivityResult>>({
    data: null,
    loading: false,
  });
  const key = wallets.map((w) => w.address.toLowerCase()).join(',');

  useEffect(() => {
    if (!enabled || wallets.length === 0) return;
    let cancelled = false;
    setState((s) => ({ data: s.data, loading: true }));
    void fetchWalletActivity(wallets)
      .then((data) => {
        if (!cancelled) setState({ data, loading: false });
      })
      .catch(() => {
        // fetchWalletActivity settles per chain and does not throw;
        // this guard only keeps the UI out of a stuck loading state.
        if (!cancelled) setState((s) => ({ data: s.data, loading: false }));
      });
    return () => {
      cancelled = true;
    };
    // `key` captures the wallet set; labels ride along in `wallets`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, enabled]);

  return state;
}

/** Live NFTs for the active wallet set (NFT Hub view only). */
export function useWalletNfts(
  wallets: readonly WalletRef[],
  isAggregated: boolean,
  enabled: boolean,
): HistoryState<NftResult> {
  const [state, setState] = useState<HistoryState<NftResult>>({
    data: null,
    loading: false,
  });
  const key = wallets.map((w) => w.address.toLowerCase()).join(',');

  useEffect(() => {
    if (!enabled || wallets.length === 0) return;
    let cancelled = false;
    setState((s) => ({ data: s.data, loading: true }));
    void fetchWalletNfts(wallets, isAggregated)
      .then((data) => {
        if (!cancelled) setState({ data, loading: false });
      })
      .catch(() => {
        if (!cancelled) setState((s) => ({ data: s.data, loading: false }));
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, isAggregated, enabled]);

  return state;
}
