import { useCallback, useEffect, useRef, useState } from 'react';
import { GAS_FEES, YIELD_POOLS } from '../data';
import type {
  Address,
  AlchemyNft,
  AlchemyTokenBalance,
  ChainId,
  GasFee,
  TokenApproval,
  YieldPool,
} from '../types';
import { loadCache, saveCache } from '../lib/cache';
import {
  fetchAlchemyNfts,
  fetchAlchemyTokenBalances,
  getAlchemyKey,
} from '../lib/alchemy';
import {
  APPROVAL_WATCHLIST,
  fetchLiveApprovals,
  fetchLiveGas,
  fetchLivePrices,
  fetchLiveYields,
  fetchNativeBalances,
  fetchTokenBalances,
  scanContractRisk,
  type ContractRiskResult,
  type TokenBalance,
} from '../lib/live';

export interface LiveData {
  /** Live USD prices by symbol, null until the first successful fetch. */
  prices: Record<string, number> | null;
  /** Live 24h changes in percent by symbol. */
  changes: Record<string, number> | null;
  /** Gas rows: live rows replace seed per chain, failures keep seed. */
  gas: GasFee[];
  gasLive: boolean;
  yields: YieldPool[];
  yieldsLive: boolean;
  /** Live approvals; null until the first fetch (then [] means truly none). */
  approvals: TokenApproval[] | null;
  approvalsLive: boolean;
  /** Native balances per EVM chain for the active wallet; null = no wallet. */
  nativeBalances: { chain: ChainId; balance: bigint }[] | null;
  /** ERC-20 balances for the watchlist tokens; null = no wallet. */
  tokenBalances: TokenBalance[] | null;
  /** Real ERC-20 balances from Alchemy (connected wallet + key only). */
  alchemyTokens: AlchemyTokenBalance[] | null;
  /** Real NFTs from Alchemy; null = Alchemy not in use (demo mode). */
  alchemyNfts: AlchemyNft[] | null;
  /** True while the Alchemy NFT read is in flight. */
  alchemyNftsLoading: boolean;
  lastUpdated: Date | null;
  /** True when at least one live source has answered. */
  live: boolean;
  /** True when prices currently come from the localStorage cache (rate-limit / offline). */
  pricesCached: boolean;
  /** True when gas rows currently come from the localStorage cache. */
  gasCached: boolean;
  /**
   * GoPlus + Sourcify risk per watchlist token contract (lowercase
   * address) — null while the first check is pending. Wallet
   * independent: token risk is a property of the contract, not the
   * visitor, so it is fetched once per mount.
   */
  approvalRisks: Record<string, ContractRiskResult | null> | null;
  /** Re-read live approvals now (used after a real revoke). */
  refreshApprovals: () => void;
  /**
   * Re-run every live refresh once (prices, gas, yields, approvals,
   * balances). Used by the manual sync button — every successful
   * refresh re-stamps lastUpdated, so the "updated" clock always
   * reflects the actual last data update.
   */
  refreshAll: () => void;
}

/**
 * Polls every live source on its own cadence: prices + gas follow
 * the Auto-Refresh Interval setting (15s / 30s / 60s / Manual only,
 * default 30s) · yields 5m · approvals 60s · balances 60s.
 * Wallet-scoped reads (approvals, balances) only run when a visitor
 * has entered a wallet address. Any failure keeps the previous value,
 * falls back to the localStorage cache (15m prices / 10m gas), and
 * only then to the public seed — the app never goes blank.
 * When a real wallet is connected AND VITE_ALCHEMY_API_KEY is set,
 * ERC-20 balances and NFTs also come from Alchemy; otherwise the
 * app stays in demo mode (direct-RPC watchlist + demo NFTs).
 */
export function useLiveData(
  wallet: Address | null,
  opts?: {
    connected?: boolean;
    chainId?: number;
    /**
     * Background polling cadence in seconds for the fast loops
     * (prices + gas); 0 = Manual only (one initial load, then only
     * the manual refresh button). Yields (5m), approvals (60s) and
     * balances (60s) keep their slower cadences. Driven by the
     * Auto-Refresh Interval setting.
     */
    refreshIntervalSec?: number;
  },
): LiveData {
  const connected = opts?.connected ?? false;
  const chainId = opts?.chainId;
  const refreshIntervalSec = opts?.refreshIntervalSec ?? 30;
  const [prices, setPrices] = useState<Record<string, number> | null>(null);
  const [changes, setChanges] = useState<Record<string, number> | null>(
    null,
  );
  const [gas, setGas] = useState<GasFee[]>([...GAS_FEES]);
  const [gasLive, setGasLive] = useState(false);
  const [yields, setYields] = useState<YieldPool[]>([...YIELD_POOLS]);
  const [yieldsLive, setYieldsLive] = useState(false);
  const [approvals, setApprovals] = useState<TokenApproval[] | null>(null);
  const [approvalsLive, setApprovalsLive] = useState(false);
  const [nativeBalances, setNativeBalances] = useState<
    { chain: ChainId; balance: bigint }[] | null
  >(null);
  const [tokenBalances, setTokenBalances] = useState<TokenBalance[] | null>(
    null,
  );
  const [alchemyTokens, setAlchemyTokens] = useState<
    AlchemyTokenBalance[] | null
  >(null);
  const [alchemyNfts, setAlchemyNfts] = useState<AlchemyNft[] | null>(null);
  const [alchemyNftsLoading, setAlchemyNftsLoading] = useState(false);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const [pricesCached, setPricesCached] = useState(false);
  const [gasCached, setGasCached] = useState(false);
  const [approvalRisks, setApprovalRisks] = useState<Record<
    string,
    ContractRiskResult | null
  > | null>(null);
  const pricesRef = useRef<{ prices: Record<string, number> } | null>(null);
  const refreshApprovalsRef = useRef<() => void>(() => {});
  const refreshAllRef = useRef<() => void>(() => {});

  const refreshApprovals = useCallback(() => {
    refreshApprovalsRef.current();
  }, []);

  const refreshAll = useCallback(() => {
    refreshAllRef.current();
  }, []);

  useEffect(() => {
    let cancelled = false;
    const timers: number[] = [];
    /**
     * Run once immediately, then repeat on an interval — unless the
     * interval is 0 (Manual only), in which case it runs once and
     * never repeats; the manual refresh button is the only trigger.
     */
    const every = (fn: () => void, ms: number) => {
      void fn();
      if (ms > 0) timers.push(window.setInterval(fn, ms));
    };

    // A new wallet means new on-chain reads — drop the old ones.
    setApprovals(null);
    setApprovalsLive(false);
    setNativeBalances(null);
    setTokenBalances(null);
    setAlchemyTokens(null);
    setAlchemyNfts(null);
    setAlchemyNftsLoading(false);

    async function refreshPrices(): Promise<void> {
      try {
        const p = await fetchLivePrices();
        if (cancelled) return;
        pricesRef.current = p;
        setPrices(p.prices);
        setChanges(p.changes);
        setPricesCached(false);
        saveCache('web3hub-cache-prices', {
          prices: p.prices,
          changes: p.changes,
        });
        setLastUpdated(new Date());
      } catch {
        // Rate-limit / offline: serve the cached value (15 min TTL).
        const cached = loadCache<{
          prices: Record<string, number>;
          changes: Record<string, number>;
        }>('web3hub-cache-prices', 15 * 60 * 1000);
        if (cached && !cancelled) {
          pricesRef.current = cached;
          setPrices(cached.prices);
          setChanges(cached.changes);
          setPricesCached(true);
          setLastUpdated(new Date());
        }
        // otherwise keep previous prices / seed
      }
    }

    async function refreshGas(): Promise<void> {
      const p = pricesRef.current?.prices;
      if (!p) return; // need native prices before gas USD math
      try {
        const live = await fetchLiveGas(p);
        if (cancelled || live.length === 0) return;
        setGas((prev) => {
          const byChain = new Map(live.map((f) => [f.chain, f]));
          return prev.map((f) => byChain.get(f.chain) ?? f);
        });
        setGasLive(true);
        setGasCached(false);
        saveCache('web3hub-cache-gas', live);
        setLastUpdated(new Date());
      } catch {
        // Rate-limit / offline: serve the cached rows (10 min TTL).
        const cached = loadCache<GasFee[]>('web3hub-cache-gas', 10 * 60 * 1000);
        if (cached && cached.length > 0 && !cancelled) {
          setGas((prev) => {
            const byChain = new Map(cached.map((f) => [f.chain, f]));
            return prev.map((f) => byChain.get(f.chain) ?? f);
          });
          // Cached rows are NOT live — gasLive stays strictly-live so
          // the Topbar pill and the Gas Tracker badge never claim
          // "live" for a fallback snapshot.
          setGasLive(false);
          setGasCached(true);
          setLastUpdated(new Date());
        }
        // otherwise keep seed gas rows
      }
    }

    async function refreshYields(): Promise<void> {
      try {
        const y = await fetchLiveYields();
        if (cancelled || y.length === 0) return;
        setYields(y);
        setYieldsLive(true);
        setLastUpdated(new Date());
      } catch {
        // keep seed pools
      }
    }

    async function refreshApprovals(): Promise<void> {
      if (!wallet) return;
      try {
        const { approvals: a, complete } = await fetchLiveApprovals(wallet);
        if (cancelled) return;
        if (!complete) {
          // Incomplete read (an RPC failed mid-scan) — the list may
          // be missing real approvals, so it must never be published
          // as a verified "clean" wallet. Drop to pending instead;
          // the next 60s poll retries. Both the KPI card and the
          // Allowances tab read this same state, so they stay in
          // agreement (pending) rather than contradicting each other.
          setApprovals(null);
          setApprovalsLive(false);
          return;
        }
        setApprovals(a);
        setApprovalsLive(true);
        setLastUpdated(new Date());
      } catch {
        // RPC unreachable — pending, never a false-clean empty list.
        if (!cancelled) {
          setApprovals(null);
          setApprovalsLive(false);
        }
      }
    }
    refreshApprovalsRef.current = () => void refreshApprovals();
    // Manual sync entry point: every refresh is idempotent and
    // guarded by `cancelled`, so running them all on demand is safe.
    refreshAllRef.current = () => {
      void refreshPrices();
      void refreshGas();
      void refreshYields();
      void refreshApprovals();
      void refreshBalances();
      void refreshTokenBalances();
      void refreshAlchemyTokens();
      void refreshAlchemyNfts();
    };

    async function refreshBalances(): Promise<void> {
      if (!wallet) return;
      try {
        const b = await fetchNativeBalances(wallet);
        if (cancelled) return;
        setNativeBalances(b);
        setLastUpdated(new Date());
      } catch {
        // keep previous balances
      }
    }

    async function refreshTokenBalances(): Promise<void> {
      if (!wallet) return;
      try {
        const b = await fetchTokenBalances(wallet);
        if (cancelled) return;
        setTokenBalances(b);
        setLastUpdated(new Date());
      } catch {
        // keep previous balances
      }
    }

    async function refreshAlchemyTokens(): Promise<void> {
      if (!wallet || !connected || !getAlchemyKey() || !chainId) {
        setAlchemyTokens(null);
        return;
      }
      try {
        const t = await fetchAlchemyTokenBalances(wallet, chainId);
        if (cancelled) return;
        setAlchemyTokens(t);
        setLastUpdated(new Date());
      } catch {
        // Alchemy down — keep the RPC watchlist, never blank the table.
        if (!cancelled) setAlchemyTokens([]);
      }
    }

    async function refreshAlchemyNfts(): Promise<void> {
      if (!wallet || !connected || !getAlchemyKey() || !chainId) {
        setAlchemyNfts(null);
        setAlchemyNftsLoading(false);
        return;
      }
      setAlchemyNftsLoading(true);
      try {
        const n = await fetchAlchemyNfts(wallet, chainId);
        if (cancelled) return;
        setAlchemyNfts(n);
        setLastUpdated(new Date());
      } catch {
        // Alchemy down — fall back to the demo grid.
        if (!cancelled) setAlchemyNfts(null);
      } finally {
        if (!cancelled) setAlchemyNftsLoading(false);
      }
    }

    // Fast loops follow the Auto-Refresh Interval setting (15s /
    // 30s / 60s / Manual only). Slow loops keep their own cadences.
    every(refreshPrices, refreshIntervalSec * 1000);
    every(refreshGas, refreshIntervalSec * 1000);
    every(refreshYields, 300000);
    every(refreshApprovals, 60000);
    every(refreshBalances, 60000);
    every(refreshTokenBalances, 60000);
    every(refreshAlchemyTokens, 60000);
    every(refreshAlchemyNfts, 300000);

    return () => {
      cancelled = true;
      timers.forEach((t) => window.clearInterval(t));
    };
  }, [wallet, connected, chainId, refreshIntervalSec]);

  // Token risk for the approval watchlist — fetched once per mount
  // (GoPlus + Sourcify per token contract; independent of wallet).
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const entries = await Promise.all(
        APPROVAL_WATCHLIST.map(async (w) => {
          try {
            const r = await scanContractRisk(w.tokenAddress, w.chain);
            return [w.tokenAddress.toLowerCase(), r] as const;
          } catch {
            return [w.tokenAddress.toLowerCase(), null] as const;
          }
        }),
      );
      if (!cancelled) setApprovalRisks(Object.fromEntries(entries));
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  return {
    prices,
    changes,
    gas,
    gasLive,
    yields,
    yieldsLive,
    approvals,
    approvalsLive,
    nativeBalances,
    tokenBalances,
    alchemyTokens,
    alchemyNfts,
    alchemyNftsLoading,
    lastUpdated,
    live: prices !== null || gasLive || yieldsLive || approvalsLive,
    pricesCached,
    gasCached,
    approvalRisks,
    refreshApprovals,
    refreshAll,
  };
}
