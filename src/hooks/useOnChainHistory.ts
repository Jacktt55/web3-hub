import { useEffect, useRef, useState } from 'react';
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
 * Live activity for the active wallet set (serverless /api when
 * available, direct Blockscout otherwise). Fetches only while
 * `enabled` (the Activity view, Export modal, or token drawer is
 * open) so idle visitors never burn explorer rate limits. No
 * polling — one fetch per wallet-set change, 60s cache underneath.
 *
 * One exception: when transactions loaded but token-amount
 * enrichment failed (public explorers have HTTP 500 stretches),
 * retry up to twice, 25s apart, so affected rows heal on their
 * own instead of sitting on "Token amount unavailable" until the
 * user navigates away. Failed responses are never cached, so the
 * retry really refetches the token data; chain-level errors
 * (e.g. Cloudflare blocks) are not retried.
 */
const ENRICHMENT_RETRY_MS = 25_000;
const ENRICHMENT_MAX_RETRIES = 2;

export function useWalletActivity(
  wallets: readonly WalletRef[],
  enabled: boolean,
): HistoryState<ActivityResult> {
  const [state, setState] = useState<HistoryState<ActivityResult>>({
    data: null,
    loading: false,
  });
  const retriesRef = useRef(0);
  const key = wallets.map((w) => w.address.toLowerCase()).join(',');

  useEffect(() => {
    if (!enabled || wallets.length === 0) return;
    retriesRef.current = 0;
    let cancelled = false;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;
    // Progressive first render: partial results replace the
    // skeleton as soon as usable rows land, while slower chains
    // (hybrid retry) merge in afterwards. Once a settled result
    // exists, partials are ignored so enrichment retries never
    // shrink the visible list.
    let settledOnce = false;

    const load = async (): Promise<void> => {
      setState((s) => ({ data: s.data, loading: true }));
      try {
        const data = await fetchWalletActivity(wallets, (partial) => {
          if (!cancelled && !settledOnce) {
            setState({ data: partial, loading: true });
          }
        });
        if (cancelled) return;
        settledOnce = true;
        setState({ data, loading: false });
        if (
          data.enrichmentIncomplete.length > 0 &&
          retriesRef.current < ENRICHMENT_MAX_RETRIES
        ) {
          retriesRef.current += 1;
          retryTimer = setTimeout(() => void load(), ENRICHMENT_RETRY_MS);
        }
      } catch {
        // fetchWalletActivity settles per chain and does not throw;
        // this guard only keeps the UI out of a stuck loading state.
      } finally {
        // Loading always clears — a skeleton must never stick.
        if (!cancelled) {
          setState((s) => (s.loading ? { data: s.data, loading: false } : s));
        }
      }
    };
    void load();

    return () => {
      cancelled = true;
      if (retryTimer !== null) clearTimeout(retryTimer);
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
    let settledOnce = false;
    setState((s) => ({ data: s.data, loading: true }));
    void (async () => {
      try {
        const data = await fetchWalletNfts(wallets, isAggregated, (partial) => {
          if (!cancelled && !settledOnce) {
            setState({ data: partial, loading: true });
          }
        });
        if (!cancelled) {
          settledOnce = true;
          setState({ data, loading: false });
        }
      } catch {
        // fetchWalletNfts settles per chain and does not throw.
      } finally {
        // Loading always clears — a skeleton must never stick.
        if (!cancelled) {
          setState((s) => (s.loading ? { data: s.data, loading: false } : s));
        }
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, isAggregated, enabled]);

  return state;
}
