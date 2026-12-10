import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  ArrowRight,
  ChevronRight,
  Percent,
  RefreshCw,
  Share2,
  ShieldCheck,
  TrendingUp,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import {
  useAccount,
  useDisconnect,
  useWaitForTransactionReceipt,
  useWriteContract,
} from 'wagmi';
import { erc20Abi } from 'viem';
import Sidebar, { MobileTabBar } from './components/layout/Sidebar';
import Topbar from './components/layout/Topbar';
import Backdrop from './components/layout/Backdrop';
import ScrollProgress from './components/layout/ScrollProgress';
import EcosystemTicker from './components/layout/EcosystemTicker';
import GasPill from './components/layout/GasPill';
import WalletAddressPill from './components/layout/WalletAddressPill';
import PortfolioSparkline from './components/PortfolioSparkline';
import DetailDrawer from './components/layout/DetailDrawer';
import Toast from './components/layout/Toast';
import type { ToastData } from './components/layout/Toast';
import SegmentedControl from './components/ui/SegmentedControl';
import TxPreviewModal from './components/layout/TxPreviewModal';
import WalletModal from './components/layout/WalletModal';
import CommandPalette from './components/layout/CommandPalette';
import SettingsDrawer from './components/layout/SettingsDrawer';
import DemoEmptyState from './components/layout/DemoEmptyState';
import Badge from './components/ui/Badge';
import CopyAddressButton from './components/ui/CopyAddressButton';
import SkeletonRow from './components/ui/SkeletonRow';
import Tooltip from './components/ui/Tooltip';
import PortfolioTable, {
  type PortfolioRow,
} from './features/crypto/PortfolioTable';
import GasTracker from './features/crypto/GasTracker';
import YieldGrid, { poolAuditBadge } from './features/crypto/YieldGrid';
import YieldSimulatorDrawer from './components/YieldSimulatorDrawer';
import ShareCardModal from './components/ShareCardModal';
import type { ShareCardAllocation } from './lib/shareCard';
import NftGrid, { NftGridSkeleton } from './features/nft/NftGrid';
import NftLookup from './features/nft/NftLookup';
import MintPassCard from './features/nft/MintPassCard';
import ContractScanner from './features/security/ContractScanner';
import ApprovalList from './features/security/ApprovalList';
import CalldataDecoder from './components/CalldataDecoder';
import ActivityLog from './features/activity/ActivityLog';
import { useLiveData } from './hooks/useLiveData';
import { useAggregatedData } from './hooks/useAggregatedData';
import { CHAINS, DEMO_NFTS, MINT_PASSES, bestVerifiedApy, chainInfo } from './data';
import { tokenColor } from './lib/tokenColors';
import {
  formatPct,
  formatUnits,
  isAddress,
  roundToCents,
  shortenAddress,
} from './lib/format';
import { useSettings } from './lib/settings';
import { findWatch, prepareRevokeTx } from './lib/live';
import { DEMO_ADDRESS } from './lib/demo';
import { usePrivacy } from './lib/privacy';
import {
  resolveActiveWallets,
  useWatchlist,
} from './lib/watchlist';
import { CHAIN_ID_NUMBERS } from './lib/rpc';
import { chainIdToName } from './lib/wagmi';
import type { TxSendState } from './components/layout/TxPreviewModal';
import { generativeArt } from './lib/generativeArt';
import type {
  Address,
  AlchemyTokenBalance,
  ChainId,
  DemoNft,
  MintPass,
  PreparedTx,
  TokenApproval,
  View,
  YieldPool,
} from './types';

const COIN_NAMES: Record<string, string> = {
  BTC: 'Bitcoin',
  ETH: 'Ethereum',
  BNB: 'BNB',
  SOL: 'Solana',
  USDT: 'Tether',
  ARB: 'Arbitrum',
};

const APY_INFO =
  'APY (Annual Percentage Yield) = estimated yearly return if funds stay in the pool, including compounding. Not a guarantee — APY can change at any time.';

interface KpiCardProps {
  label: string;
  value: string;
  sub: string;
  icon: LucideIcon;
  /** Plain-language "?" explanation shown next to the label. */
  info?: string;
  /** Show layout-matched shimmer bars instead of the value. */
  loading?: boolean;
  /** Optional action row under the subtitle (e.g. "Review Approvals →"). */
  action?: ReactNode;
}

function KpiCard({
  label,
  value,
  sub,
  icon: Icon,
  info,
  loading = false,
  action,
}: KpiCardProps) {
  return (
    <div className="bento-card rounded-xl border border-line bg-surface p-6 transition-colors duration-150">
      <p className="flex items-center gap-2 text-xs font-medium text-muted">
        <Icon className="h-4 w-4 text-muted" />
        {label}
        {info && (
          <Tooltip text={info}>
            <span className="flex h-4 w-4 cursor-help items-center justify-center rounded-full border border-line bg-surface-2 text-[10px] font-bold text-muted hover:border-accent hover:text-white">
              ?
            </span>
          </Tooltip>
        )}
      </p>
      {loading ? (
        <>
          <div className="skeleton-shimmer mt-2.5 h-7 w-3/4 rounded-lg" />
          <div className="skeleton-shimmer mt-2.5 h-3 w-1/2 rounded-lg" />
        </>
      ) : (
        <>
          <p className="mt-2.5 truncate num text-2xl font-semibold text-white">
            {value}
          </p>
          <p className="mt-1 truncate text-xs text-muted">{sub}</p>
          {action && <div className="mt-3">{action}</div>}
        </>
      )}
    </div>
  );
}

type DrawerState =
  | { kind: 'token'; row: PortfolioRow }
  | { kind: 'pool'; pool: YieldPool }
  | { kind: 'nft'; nft: DemoNft }
  | null;

export default function App() {
  const [view, setView] = useState<View>('overview');
  const [toast, setToast] = useState<ToastData | null>(null);
  const [pendingTx, setPendingTx] = useState<PreparedTx | null>(null);
  /** Revoke target (token contract + spender + chain) for the real send. */
  const [revokeTarget, setRevokeTarget] = useState<{
    tokenAddress: Address;
    spenderAddress: Address;
    chain: ChainId;
    token: string;
    spender: string;
  } | null>(null);
  const [revokeSend, setRevokeSend] = useState<TxSendState>({
    status: 'idle',
  });
  const [walletModalOpen, setWalletModalOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const { mask } = usePrivacy();
  /**
   * Centralized preferences (Settings drawer): base currency,
   * dust threshold, refresh interval, custom RPC. The dust
   * threshold is the single source of truth for both the Overview
   * "Hide dust" toggle and the PortfolioTable filter — there is no
   * separate boolean dust state anymore.
   */
  const { settings, setDustThreshold, formatMoney, formatMoneyCompact } =
    useSettings();
  const [cryptoTab, setCryptoTab] = useState<'portfolio' | 'yields'>(
    'portfolio',
  );
  const [nftTab, setNftTab] = useState<'collection' | 'mint'>(
    'collection',
  );
  const [securityTab, setSecurityTab] = useState<
    'scan' | 'allowances' | 'decoder'
  >('scan');
  const [tabLoading, setTabLoading] = useState(false);
  /** Shimmer on the two wallet KPI cards until the first balance read lands (max 12s). */
  const [kpiLoading, setKpiLoading] = useState(false);
  const [drawer, setDrawer] = useState<DrawerState>(null);
  /** Pool open in the yield + IL simulator drawer. */
  const [simPool, setSimPool] = useState<YieldPool | null>(null);
  /** Share card ("Export Flex Card") modal on Overview. */
  const [shareCardOpen, setShareCardOpen] = useState(false);
  /**
   * Manual sync: spin the icon and re-run every live refresh via the
   * hook (live.refreshAll). Each successful refresh re-stamps
   * live.lastUpdated, so the "updated" clock always reflects the
   * actual last data update — no local timestamp override is kept,
   * because a sticky override would freeze the clock at the click
   * time and shadow the polling updates forever.
   */
  const [syncing, setSyncing] = useState(false);
  const [tokenSimAmount, setTokenSimAmount] = useState('1');
  const [poolSimAmount, setPoolSimAmount] = useState('1000');
  const [poolSimMonths, setPoolSimMonths] = useState(12);
  /**
   * Active wallet — the VISITOR's own address, saved in this browser
   * only. Null = no wallet entered yet. The app has no default wallet
   * and no personal data: it is a public tool.
   */
  const [wallet, setWallet] = useState<Address | null>(() => {
    const saved =
      typeof window === 'undefined'
        ? null
        : window.localStorage.getItem('web3hub-wallet');
    return isAddress(saved) ? (saved as Address) : null;
  });

  /** Real connected wallet (wagmi) — takes precedence over manual. */
  const {
    address: wagmiAddress,
    chainId: wagmiChainId,
    isConnected,
  } = useAccount();
  const { disconnect } = useDisconnect();

  /**
   * Multi-wallet watchlist — saved addresses + selection (connected /
   * single entry / all aggregated). The resolved list is what every
   * view reads; the first entry is the "primary" wallet for the
   * single-wallet live hook (prices, gas, yields, Alchemy).
   */
  const watchlist = useWatchlist();
  const activeWallets = useMemo(
    () =>
      resolveActiveWallets(watchlist.selection, {
        connectedAddress: (wagmiAddress as Address | undefined) ?? null,
        manualAddress: wallet,
        entries: watchlist.entries,
      }),
    [watchlist.selection, watchlist.entries, wagmiAddress, wallet],
  );
  const activeWallet: Address | null =
    activeWallets[0]?.address ?? null;
  /** True when "All Wallets" is selected and 2+ wallets exist. */
  const isAggregated =
    watchlist.selection.kind === 'all' && activeWallets.length > 1;
  const aggregated = useAggregatedData(
    isAggregated ? activeWallets : [],
    isAggregated,
  );

  const live = useLiveData(activeWallet, {
    connected: isConnected,
    chainId: wagmiChainId,
    refreshIntervalSec: settings.refreshInterval,
  });
  const lastConnectedRef = useRef<string | null>(null);

  useEffect(() => {
    if (isConnected && wagmiAddress && lastConnectedRef.current !== wagmiAddress) {
      lastConnectedRef.current = wagmiAddress;
      showToast(
        `Wallet connected: ${shortenAddress(wagmiAddress)}${wagmiChainId ? ` · ${chainIdToName(wagmiChainId) ?? `chain ${wagmiChainId}`}` : ''}.`,
        'success',
      );
    }
    if (!isConnected) lastConnectedRef.current = null;
  }, [isConnected, wagmiAddress, wagmiChainId]);

  /**
   * Real revoke send (wagmi/viem writeContract). The visitor already
   * saw the full preview in TxPreviewModal; their wallet still asks
   * for the final signature. Only runs when a real wallet is
   * connected — demo mode stays preview-only.
   */
  const {
    writeContract,
    data: revokeHash,
    isPending: isRevokePending,
    error: revokeWriteError,
  } = useWriteContract();
  const { isLoading: isRevokeConfirming, isSuccess: isRevokeConfirmed } =
    useWaitForTransactionReceipt({ hash: revokeHash });

  useEffect(() => {
    if (isRevokePending) {
      setRevokeSend({ status: 'pending' });
    } else if (isRevokeConfirming && revokeHash) {
      setRevokeSend({ status: 'confirming', hash: revokeHash });
    }
  }, [isRevokePending, isRevokeConfirming, revokeHash]);

  useEffect(() => {
    if (isRevokeConfirmed && revokeHash) {
      setRevokeSend({ status: 'success', hash: revokeHash });
      showToast(
        `Revoke sent: ${revokeHash.slice(0, 10)}…${revokeHash.slice(-8)}.`,
        'success',
      );
      live.refreshApprovals();
      window.setTimeout(() => setPendingTx(null), 2500);
    }
  }, [isRevokeConfirmed, revokeHash]);

  useEffect(() => {
    if (revokeWriteError) {
      const msg =
        revokeWriteError.message.includes('User rejected') ||
        revokeWriteError.message.includes('denied')
          ? 'Transaction cancelled in wallet.'
          : 'Failed to send transaction — check the chain and gas balance.';
      setRevokeSend({ status: 'error', error: msg });
      showToast(msg);
    }
  }, [revokeWriteError]);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 3200);
    return () => window.clearTimeout(t);
  }, [toast]);

  /** 800ms skeleton transition when switching tabs. */
  useEffect(() => {
    setTabLoading(true);
    const t = window.setTimeout(() => setTabLoading(false), 800);
    return () => window.clearTimeout(t);
  }, [cryptoTab]);

  /** Ctrl+K / Cmd+K opens the command palette from anywhere. */
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent): void {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((o) => !o);
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  /** KPI shimmer: on while a wallet is set but no balance read has landed yet. */
  const balancesPending = isAggregated
    ? aggregated.loading
    : live.nativeBalances === null && live.tokenBalances === null;
  useEffect(() => {
    if (activeWallet === null) {
      setKpiLoading(false);
      return;
    }
    if (!balancesPending) {
      setKpiLoading(false);
      return;
    }
    setKpiLoading(true);
    const t = window.setTimeout(() => setKpiLoading(false), 12000);
    return () => window.clearTimeout(t);
  }, [activeWallet, balancesPending]);

  function showToast(message: string, kind: ToastData['kind'] = 'info'): void {
    setToast({ id: Date.now(), message, kind });
  }

  /** Merged portfolio rows: native balances + ERC-20 watchlist balances. */
  const portfolioRows = useMemo<PortfolioRow[]>(() => {
    if (!activeWallet) return [];
    // Aggregated mode: summed balances across all watched wallets,
    // with per-wallet attribution badges on each row. Alchemy overlay
    // is skipped here — it only covers the connected wallet.
    if (isAggregated) {
      if (!aggregated.native || !aggregated.tokens) return [];
      const rows: PortfolioRow[] = [];
      for (const n of aggregated.native) {
        const chain = chainInfo(n.chain);
        rows.push({
          id: `native-${n.chain}`,
          symbol: chain.nativeSymbol,
          name: `${chain.name} (native)`,
          chain: n.chain,
          isNative: true,
          balance: Number(formatUnits(n.balance, 18)),
          priceUsd: live.prices?.[chain.nativeSymbol],
          change24h: live.changes?.[chain.nativeSymbol],
          walletBreakdown: n.walletBreakdown.map((h) => ({
            walletAddress: h.walletAddress,
            walletLabel: h.walletLabel,
            balance: Number(formatUnits(h.balance, 18)),
          })),
        });
      }
      for (const t of aggregated.tokens) {
        const isStable = t.token === 'USDT' || t.token === 'USDC';
        const priceSymbol = t.token === 'WETH' ? 'ETH' : t.token;
        rows.push({
          id: `token-${t.token}-${t.chain}`,
          symbol: t.token,
          name:
            t.token === 'WETH'
              ? 'Wrapped Ether'
              : t.token === 'USDT'
                ? 'Tether'
                : t.token === 'USDC'
                  ? 'USD Coin'
                  : t.token,
          chain: t.chain,
          isNative: false,
          balance: Number(formatUnits(t.balance, t.decimals)),
          priceUsd: isStable
            ? (live.prices?.USDT ?? 1)
            : live.prices?.[priceSymbol],
          change24h: isStable
            ? (live.changes?.USDT ?? 0)
            : live.changes?.[priceSymbol],
          contract: t.contractAddress as Address,
          walletBreakdown: t.walletBreakdown.map((h) => ({
            walletAddress: h.walletAddress,
            walletLabel: h.walletLabel,
            balance: Number(formatUnits(h.balance, t.decimals)),
          })),
        });
      }
      return rows;
    }
    const rows: PortfolioRow[] = [];
    for (const b of live.nativeBalances ?? []) {
      const chain = chainInfo(b.chain);
      const symbol = chain.nativeSymbol;
      rows.push({
        id: `native-${b.chain}`,
        symbol,
        name: `${chain.name} (native)`,
        chain: b.chain,
        isNative: true,
        balance: Number(formatUnits(b.balance, 18)),
        priceUsd: live.prices?.[symbol],
        change24h: live.changes?.[symbol],
      });
    }
    for (const t of live.tokenBalances ?? []) {
      const isStable = t.token === 'USDT' || t.token === 'USDC';
      const priceSymbol = t.token === 'WETH' ? 'ETH' : t.token;
      rows.push({
        id: `token-${t.token}-${t.chain}`,
        symbol: t.token,
        name:
          t.token === 'WETH'
            ? 'Wrapped Ether'
            : t.token === 'USDT'
              ? 'Tether'
              : t.token === 'USDC'
                ? 'USD Coin'
                : t.token,
        chain: t.chain,
        isNative: false,
        balance: Number(formatUnits(t.balance, t.decimals)),
        priceUsd: isStable
          ? (live.prices?.USDT ?? 1)
          : live.prices?.[priceSymbol],
        change24h: isStable
          ? (live.changes?.USDT ?? 0)
          : live.changes?.[priceSymbol],
        contract: t.tokenAddress as Address,
      });
    }
    // Real Alchemy balances (connected wallet + key only): overlay the
    // watchlist rows by contract, keep only tokens with a known price.
    const seenContracts = new Set(
      rows
        .map((r) => r.contract?.toLowerCase())
        .filter((c): c is string => Boolean(c)),
    );
    const alchemyRows = (live.alchemyTokens ?? [])
      .map((t) => {
        const priceUsd = live.prices?.[t.symbol.toUpperCase()];
        return { t, priceUsd };
      })
      .filter(
        (x): x is { t: AlchemyTokenBalance; priceUsd: number } =>
          x.priceUsd !== undefined &&
          !seenContracts.has(x.t.contractAddress.toLowerCase()),
      )
      .map(({ t, priceUsd }) => ({
        id: `alchemy-${t.contractAddress.toLowerCase()}`,
        symbol: t.symbol,
        name: t.name,
        chain: (t.chainId === 1
          ? 'ethereum'
          : t.chainId === 8453
            ? 'base'
            : t.chainId === 42161
              ? 'arbitrum'
              : t.chainId === 137
                ? 'polygon'
                : 'bsc') as ChainId,
        isNative: false,
        balance: Number(formatUnits(t.balance, t.decimals)),
        priceUsd,
        change24h: live.changes?.[t.symbol.toUpperCase()],
        contract: t.contractAddress as Address,
      }))
      .sort((a, b) => b.balance * (b.priceUsd ?? 0) - a.balance * (a.priceUsd ?? 0))
      .slice(0, 12);
    rows.push(...alchemyRows);
    return rows;
  }, [
    activeWallet,
    isAggregated,
    aggregated.native,
    aggregated.tokens,
    live.nativeBalances,
    live.tokenBalances,
    live.alchemyTokens,
    live.prices,
    live.changes,
  ]);

  /** Null while the first wallet read is still pending. */
  const tableRows =
    activeWallet === null
      ? []
      : isAggregated
        ? aggregated.native === null && aggregated.tokens === null
          ? null
          : portfolioRows
        : live.nativeBalances === null && live.tokenBalances === null
          ? null
          : portfolioRows;

  const portfolioStats = useMemo(() => {
    const valued = portfolioRows.filter(
      (r) => r.priceUsd !== undefined && r.change24h !== undefined,
    );
    const total = roundToCents(
      portfolioRows.reduce(
        (s, r) =>
          s + (r.priceUsd !== undefined ? r.balance * r.priceUsd : 0),
        0,
      ),
    );
    const denom = valued.reduce(
      (s, r) => s + r.balance * (r.priceUsd ?? 0),
      0,
    );
    const weighted = valued.reduce(
      (s, r) => s + r.balance * (r.priceUsd ?? 0) * (r.change24h ?? 0),
      0,
    );
    return {
      total,
      changePct: denom > 0 ? weighted / denom : undefined,
      changeUsd: weighted / 100,
      chainCount: new Set(portfolioRows.map((r) => r.chain)).size,
      hasPrice: portfolioRows.some((r) => r.priceUsd !== undefined),
    };
  }, [portfolioRows]);

  /**
   * Overview APY card — verified, high-TVL pools only, so the card never
   * showcases an extreme outlier APY from a thin or risky pool.
   */
  const bestPool = useMemo(
    () => bestVerifiedApy(live.yields),
    [live.yields],
  );

  /**
   * Top-5 asset allocation by USD value, for the privacy-safe share
   * card — percentages only, no exact balances leave the browser.
   */
  const shareAllocation = useMemo<ShareCardAllocation[]>(() => {
    const bySymbol = new Map<
      string,
      { label: string; value: number; color: string }
    >();
    for (const row of portfolioRows) {
      if (row.priceUsd === undefined) continue;
      const value = row.balance * row.priceUsd;
      if (!(value > 0)) continue;
      const prev = bySymbol.get(row.symbol);
      if (prev) {
        prev.value += value;
      } else {
        bySymbol.set(row.symbol, {
          label: row.symbol,
          value,
          // Token brand color (shared map) — the allocation bar and the
          // Holdings dots read the same color, so they cannot drift.
          color: tokenColor(row.symbol, chainInfo(row.chain).color),
        });
      }
    }
    const total = [...bySymbol.values()].reduce((s, x) => s + x.value, 0);
    return [...bySymbol.values()]
      .sort((a, b) => b.value - a.value)
      .slice(0, 5)
      .map((x) => ({
        label: x.label,
        pct: total > 0 ? (x.value / total) * 100 : 0,
        color: x.color,
      }));
  }, [portfolioRows]);

  /**
   * Top holdings by USD value for the Overview hero list — the full
   * table lives in Crypto & DeFi; this is the quiet top-8 summary.
   */
  const topHoldings = useMemo(
    () =>
      portfolioRows
        .map((r) => ({
          ...r,
          value:
            r.priceUsd !== undefined ? r.balance * r.priceUsd : undefined,
        }))
        .filter((r) => r.value !== undefined)
        .sort((a, b) => (b.value ?? 0) - (a.value ?? 0))
        .slice(0, 8),
    [portfolioRows],
  );

  /**
   * Exactly the rows the hero Holdings list renders (top-8, minus dust
   * when the threshold is on). The summary counter below derives from
   * THIS array — never from portfolioRows — so the "X assets · Y
   * chains" count and the rendered rows can never disagree again.
   * The dust threshold comes from Settings (shared with the
   * PortfolioTable filter); 0 = Off.
   * (Root cause of the old 7-vs-8 mismatch: the counter counted all
   * portfolioRows while Holdings dropped the unpriced Polygon/POL row —
   * DefiLlama no longer serves a price for the legacy
   * coingecko:matic-network id, so the row had no priceUsd. The POL
   * price source is fixed in src/lib/live.ts; the counter derivation
   * is the structural guard.)
   */
  const displayedHoldings = useMemo(
    () =>
      topHoldings.filter(
        (r) =>
          settings.dustThreshold === 0 ||
          (r.value ?? 0) >= settings.dustThreshold,
      ),
    [topHoldings, settings.dustThreshold],
  );

  const holdingCounts = useMemo(
    () => ({
      assets: displayedHoldings.length,
      chains: new Set(displayedHoldings.map((r) => r.chain)).size,
    }),
    [displayedHoldings],
  );

  /**
   * Effective approvals: in aggregated mode the union across all
   * watched wallets (each row tagged with its owner); otherwise the
   * single-wallet live read.
   */
  const effectiveApprovals = isAggregated
    ? aggregated.approvals
    : live.approvals;
  const effectiveApprovalsLive = isAggregated
    ? aggregated.approvals !== null
    : live.approvalsLive;

  /** Health score from live approvals: 100 minus penalties. */
  const securityScore = useMemo(() => {
    if (
      !activeWallet ||
      !effectiveApprovalsLive ||
      effectiveApprovals === null
    ) {
      return null;
    }
    let score = 100;
    for (const a of effectiveApprovals) {
      if (a.allowance === 'Unlimited') score -= 20;
      if (a.risk === 'medium') score -= 10;
      if (a.risk === 'high' || a.risk === 'critical') score -= 25;
    }
    return Math.max(0, score);
  }, [activeWallet, effectiveApprovals, effectiveApprovalsLive]);

  /**
   * Approval exposure, computed from real data — never hardcoded.
   * Per approval: the USD value of the approved token the wallet
   * actually holds (balance × live price). Unlimited allowances
   * expose the full balance; concrete allowances (e.g. "10 BNB")
   * expose min(allowance, balance). Rows without a live price
   * contribute $0.
   */
  const approvalExposure = useMemo(() => {
    if (effectiveApprovals === null) return null;
    let atRisk = 0;
    for (const a of effectiveApprovals) {
      const rows = portfolioRows.filter(
        (r) =>
          r.symbol === a.token &&
          r.chain === a.chain &&
          r.priceUsd !== undefined,
      );
      if (rows.length === 0) continue;
      const balance = rows.reduce((s, r) => s + r.balance, 0);
      const price = rows[0].priceUsd ?? 0;
      if (a.allowance === 'Unlimited') {
        atRisk += balance * price;
      } else {
        const m = a.allowance.match(/([\d.]+)/);
        const amt = m ? Number.parseFloat(m[1]) : Number.NaN;
        if (Number.isFinite(amt)) {
          atRisk += Math.min(amt, balance) * price;
        }
      }
    }
    return { count: effectiveApprovals.length, atRisk };
  }, [effectiveApprovals, portfolioRows]);

  function handleApplyWallet(address: Address): void {
    setWallet(address);
    window.localStorage.setItem('web3hub-wallet', address);
    // A manually applied address is the "connected" source — the
    // switcher follows it so the views stay in sync.
    watchlist.select({ kind: 'connected' });
    setWalletModalOpen(false);
    showToast(
      `Active wallet: ${address.slice(0, 6)}…${address.slice(-4)}.`,
      'success',
    );
  }

  function handleDisconnectWallet(): void {
    if (isConnected) disconnect();
    setWallet(null);
    window.localStorage.removeItem('web3hub-wallet');
    watchlist.select({ kind: 'connected' });
    setWalletModalOpen(false);
    showToast('Wallet disconnected.');
  }

  /** One-click demo portfolio (vitalik.eth, public address). */
  function handleTryDemo(): void {
    handleApplyWallet(DEMO_ADDRESS);
  }

  /** Manual sync: spin the icon and re-run every live refresh. */
  function handleManualSync(): void {
    if (syncing) return;
    setSyncing(true);
    live.refreshAll();
    window.setTimeout(() => setSyncing(false), 800);
  }

  /** Jump to the Security Scanner's Allowances tab from a KPI card. */
  function handleReviewApprovals(): void {
    setSecurityTab('allowances');
    setView('security');
  }

  async function handleRevokeRequest(
    approval: TokenApproval,
  ): Promise<void> {
    if (!activeWallet) {
      showToast('Enter a wallet address first.');
      return;
    }
    const watch = findWatch(approval.token, approval.spender);
    if (!watch) {
      showToast('This approval is not in the live watchlist.');
      return;
    }
    try {
      const nativePrice =
        live.prices?.[watch.chain === 'bsc' ? 'BNB' : 'ETH'] ?? 0;
      // In aggregated mode the revoke must come from the wallet that
      // actually owns the approval, not the primary wallet.
      const from = approval.walletAddress ?? activeWallet;
      const tx = await prepareRevokeTx(watch, nativePrice, from);
      setRevokeTarget({
        tokenAddress: watch.tokenAddress as Address,
        spenderAddress: watch.spenderAddress as Address,
        chain: watch.chain,
        token: approval.token,
        spender: approval.spender,
      });
      setRevokeSend({ status: 'idle' });
      setPendingTx(tx);
      showToast(
        `Revoke preview ${approval.token} → ${approval.spender} ready — check the modal for details.`,
      );
    } catch {
      showToast('Failed to prepare the revoke preview — RPC not responding.');
    }
  }

  /** Sends the real approve(spender, 0) from the connected wallet. */
  function handleSendRevoke(): void {
    if (!revokeTarget || !isConnected) return;
    const neededChain = CHAIN_ID_NUMBERS[revokeTarget.chain];
    if (wagmiChainId !== neededChain) {
      showToast(
        `Switch your wallet network to ${chainInfo(revokeTarget.chain).name} first (currently ${chainIdToName(wagmiChainId) ?? 'unknown'}).`,
      );
      return;
    }
    setRevokeSend({ status: 'pending' });
    writeContract({
      address: revokeTarget.tokenAddress,
      abi: erc20Abi,
      functionName: 'approve',
      args: [revokeTarget.spenderAddress, 0n],
      chainId: neededChain,
    });
  }

  function handleMintPreview(pass: MintPass): void {
    showToast(
      `“${pass.title}” is a demo pass — there is no live contract for this mint yet.`,
    );
  }

  function openTokenDrawer(row: PortfolioRow): void {
    setTokenSimAmount('1');
    setDrawer({ kind: 'token', row });
  }

  function openPoolDrawer(pool: YieldPool): void {
    setPoolSimAmount('1000');
    setPoolSimMonths(12);
    setDrawer({ kind: 'pool', pool });
  }

  function openNftDrawer(nft: DemoNft): void {
    setDrawer({ kind: 'nft', nft });
  }

  /**
   * Per-chain explorer links for one wallet address — shared by the
   * single-wallet and aggregate renderings of "History in Explorer".
   */
  function explorerLinksFor(address: Address): ReactNode {
    return CHAINS.filter((c) =>
      ['ethereum', 'bsc', 'base', 'arbitrum', 'polygon'].includes(c.id),
    ).map((c) => (
      <li
        key={c.id}
        className="flex items-center justify-between gap-3 py-3.5"
      >
        <span className="flex items-center gap-2 text-sm font-medium text-white">
          <i
            className="h-2 w-2 rounded-full"
            style={{ backgroundColor: c.color }}
          />
          {c.name}
        </span>
        <a
          href={`${c.explorer}/address/${address}`}
          target="_blank"
          rel="noreferrer"
          className="text-xs font-semibold text-accent hover:underline"
        >
          View on {new URL(c.explorer).hostname} ↗
        </a>
      </li>
    ));
  }

  return (
    <div className="min-h-screen">
      <Backdrop />
      <ScrollProgress />
      <Sidebar view={view} onNavigate={setView} />

      <div className="relative z-10 lg:pl-56">
        <Topbar
          view={view}
          gasFees={live.gas}
          gasLive={live.gasLive}
          gasCached={live.gasCached}
          watchlist={{
            entries: watchlist.entries,
            selection: watchlist.selection,
            connectedAddress: (wagmiAddress as Address | undefined) ?? null,
            manualAddress: wallet,
            isConnected,
            onSelect: watchlist.select,
            onAdd: watchlist.addEntry,
            onRemove: watchlist.removeEntry,
            onRename: watchlist.renameEntry,
            onOpenWalletModal: () => setWalletModalOpen(true),
            onOpenSettings: () => setSettingsOpen(true),
          }}
          onWalletClick={() => setWalletModalOpen(true)}
          onOpenPalette={() => setPaletteOpen(true)}
          onOpenSettings={() => setSettingsOpen(true)}
        />

        <main className="mx-auto max-w-6xl px-4 pb-24 pt-6 sm:px-6 lg:pb-14">
          <div className="mb-6 flex flex-wrap items-center gap-2 text-xs text-muted">
            <span
              className={`h-2 w-2 shrink-0 rounded-full ${
                live.live ? 'bg-profit' : 'bg-amber'
              }`}
            />
            <span>
              {live.live
                ? `Live · updated ${live.lastUpdated?.toLocaleTimeString('en-GB') ?? '—'}`
                : live.pricesCached || live.gasCached
                  ? 'Cached · stored data in use (rate-limit / offline)'
                  : 'Waiting for first live data…'}
            </span>
            {/* Manual-only mode: background polling is off. */}
            {settings.refreshInterval === 0 && live.live && (
              <span className="rounded-full border border-line bg-surface px-2 py-0.5 font-mono text-[10px] uppercase tracking-wide text-muted">
                Manual refresh
              </span>
            )}
            {/* Manual sync — spins and re-runs every live refresh. */}
            <button
              onClick={handleManualSync}
              disabled={syncing}
              title="Refresh data now"
              aria-label="Refresh data now"
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-line bg-surface text-muted transition-colors duration-150 hover:border-white/15 hover:text-white disabled:opacity-70"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`}
              />
            </button>
            {/* Gas pill — mobile only; on sm+ it lives in the top header. */}
            <div className="sm:hidden">
              <GasPill
                gasFees={live.gas}
                gasLive={live.gasLive}
                gasCached={live.gasCached}
              />
            </div>
            {/* Active wallet address pill — right-aligned. */}
            <div className="ml-auto">
              <WalletAddressPill address={activeWallet} />
            </div>
          </div>

          <div key={view} className="anim-view">
          {view === 'overview' && (
            <div className="space-y-6">
              {/* Ecosystem ticker — right below the Live status bar. */}
              <EcosystemTicker />
              {activeWallet === null && (
                <DemoEmptyState
                  onTryDemo={handleTryDemo}
                  onConnect={() => setWalletModalOpen(true)}
                />
              )}
              {/* Serene hero — Net Worth, allocation bar, top holdings. */}
              <section className="bento-card anim-view rounded-xl border border-line bg-surface p-6 sm:p-8">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="min-w-0">
                    <p className="text-xs font-medium uppercase tracking-wider text-muted">
                      Total Net{' '}
                      <em className="font-serif normal-case italic tracking-normal text-ink">
                        Worth
                      </em>
                    </p>
                    {kpiLoading ? (
                      <>
                        <div className="skeleton-shimmer mt-3 h-11 w-64 rounded-lg" />
                        <div className="skeleton-shimmer mt-3 h-3 w-40 rounded-lg" />
                      </>
                    ) : (
                      <>
                        <p className="mt-2 truncate num text-4xl font-semibold tracking-tight text-white sm:text-5xl">
                          {activeWallet === null
                            ? '—'
                            : portfolioStats.hasPrice
                              ? mask(formatMoney(portfolioStats.total))
                              : '—'}
                        </p>
                        <p className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted">
                          <span>
                            {activeWallet === null
                              ? 'Enter a wallet to see its value'
                              : isAggregated
                                ? `Combined across ${activeWallets.length} wallets · ${holdingCounts.assets} assets · ${holdingCounts.chains} chains`
                                : `${holdingCounts.assets} assets · ${holdingCounts.chains} chains`}
                          </span>
                          {portfolioStats.changePct !== undefined && (
                            <span
                              className={`font-mono tabular-nums ${
                                portfolioStats.changePct >= 0
                                  ? 'text-profit'
                                  : 'text-loss'
                              }`}
                            >
                              {mask(formatPct(portfolioStats.changePct))} · 24h
                            </span>
                          )}
                        </p>
                      </>
                    )}
                  </div>
                  {activeWallet !== null &&
                    portfolioStats.hasPrice &&
                    portfolioStats.changePct !== undefined && (
                      <PortfolioSparkline
                        total={portfolioStats.total}
                        changePct={portfolioStats.changePct}
                      />
                    )}
                  <button
                    onClick={() => setShareCardOpen(true)}
                    className="flex items-center gap-2 rounded-lg border border-line bg-surface px-4 py-2.5 text-sm font-semibold text-ink transition-colors duration-150 hover:border-white/15 hover:text-white"
                  >
                    <Share2 className="h-4 w-4 text-accent" />
                    Export Flex Card
                  </button>
                </div>

                {shareAllocation.length > 0 && (
                  <div className="mt-6">
                    <div className="flex h-2 w-full overflow-hidden rounded-full bg-surface-2">
                      {shareAllocation.map((a) => (
                        <span
                          key={a.label}
                          className="h-full"
                          style={{
                            width: `${a.pct}%`,
                            backgroundColor: a.color,
                          }}
                        />
                      ))}
                    </div>
                    <div className="mt-2.5 flex flex-wrap gap-x-4 gap-y-1">
                      {shareAllocation.map((a) => (
                        <span
                          key={a.label}
                          className="flex items-center gap-1.5 text-xs text-muted"
                        >
                          <i
                            className="h-2 w-2 rounded-full"
                            style={{
                              backgroundColor: a.color,
                            }}
                          />
                          {a.label}{' '}
                          <span className="font-mono tabular-nums text-slate-300">
                            {a.pct.toFixed(1)}%
                          </span>
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </section>

              {activeWallet !== null && topHoldings.length > 0 && (
                <section
                  className="bento-card anim-view rounded-xl border border-line bg-surface p-6"
                  style={{ animationDelay: '40ms' }}
                >
                  <div className="mb-1 flex items-center justify-between gap-3">
                    <h2 className="text-sm font-semibold text-white">
                      Holdings
                    </h2>
                    <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-muted">
                      <input
                        type="checkbox"
                        checked={settings.dustThreshold > 0}
                        onChange={(e) =>
                          setDustThreshold(e.target.checked ? 10 : 0)
                        }
                        className="h-4 w-4 accent-[#38BDF8]"
                      />
                      Hide dust (&lt;${settings.dustThreshold || 10})
                    </label>
                  </div>
                  <ul className="divide-y divide-line">
                    {displayedHoldings.map((r) => {
                      const chain = chainInfo(r.chain);
                      return (
                        <li key={r.id}>
                          <button
                            onClick={() => openTokenDrawer(r)}
                            className="group flex w-full items-center justify-between gap-3 py-3.5 text-left transition-colors duration-150 hover:bg-surface-2/40"
                          >
                            <span className="flex min-w-0 items-center gap-2.5">
                              <i
                                className="h-2 w-2 shrink-0 rounded-full"
                                style={{
                                  backgroundColor: tokenColor(
                                    r.symbol,
                                    chain.color,
                                  ),
                                }}
                              />
                                <span className="truncate text-sm font-semibold text-white">
                                  {r.symbol}
                                </span>
                                <span className="hidden truncate text-xs text-muted sm:inline">
                                  {r.name}
                                </span>
                                <span className="hidden shrink-0 items-center gap-1 rounded-full border border-line bg-bg px-2 py-0.5 text-[10px] font-medium text-muted sm:inline-flex">
                                  <i
                                    className="h-1.5 w-1.5 rounded-full"
                                    style={{
                                      backgroundColor: chain.color,
                                    }}
                                  />
                                  {chain.name}
                                </span>
                                {isAggregated &&
                                  r.walletBreakdown &&
                                  r.walletBreakdown.length > 1 && (
                                    <span className="hidden flex-wrap gap-1 sm:inline-flex">
                                      {r.walletBreakdown
                                        .slice(0, 3)
                                        .map((h) => (
                                          <span
                                            key={h.walletAddress}
                                            title={`${h.walletLabel} — ${h.walletAddress}`}
                                            className="inline-flex items-center gap-1 rounded-full border border-line bg-bg px-2 py-0.5 text-[10px] font-medium text-slate-300"
                                          >
                                            {h.walletLabel} ·{' '}
                                            {shortenAddress(h.walletAddress)}
                                          </span>
                                        ))}
                                      {r.walletBreakdown.length > 3 && (
                                        <span className="inline-flex items-center rounded-full border border-line bg-bg px-2 py-0.5 text-[10px] font-medium text-muted">
                                          +{r.walletBreakdown.length - 3} more
                                        </span>
                                      )}
                                    </span>
                                  )}
                              </span>
                              <span className="flex shrink-0 items-center gap-1.5">
                                <span className="text-right">
                                  <span className="block font-mono text-sm tabular-nums text-white">
                                    {r.value !== undefined
                                      ? mask(formatMoney(r.value))
                                      : '—'}
                                  </span>
                                  <span className="block font-mono text-xs tabular-nums text-muted">
                                    {mask(
                                      r.balance.toLocaleString('en-US', {
                                        maximumFractionDigits: 4,
                                      }),
                                    )}{' '}
                                    {r.symbol}
                                  </span>
                                </span>
                                <ChevronRight className="h-4 w-4 shrink-0 text-faint transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-muted" />
                              </span>
                            </button>
                          </li>
                        );
                      })}
                  </ul>
                </section>
              )}

              <div
                className="anim-view grid grid-cols-1 gap-6 sm:grid-cols-3"
                style={{ animationDelay: '80ms' }}
              >
                <KpiCard
                  label="24h Portfolio Change"
                  value={
                    portfolioStats.changePct !== undefined
                      ? mask(formatPct(portfolioStats.changePct))
                      : '—'
                  }
                  sub={
                    portfolioStats.changePct !== undefined
                      ? `≈ ${mask(formatMoney(portfolioStats.changeUsd))} in 24h`
                      : 'Enter a wallet to see the change'
                  }
                  icon={TrendingUp}
                  loading={kpiLoading}
                />
                <KpiCard
                  label="Estimated Annual Yield (APY)"
                  value={bestPool ? `${bestPool.apy.toFixed(1)}%` : '—'}
                  sub={
                    bestPool
                      ? `Top pool · ${bestPool.protocol} · ${bestPool.pair} · TVL ${formatMoneyCompact(bestPool.tvlUsd)} · ${bestPool.risk} risk`
                      : live.yields.length === 0
                        ? 'Pool data unavailable — check connection'
                        : 'No verified pools available'
                  }
                  icon={Percent}
                  info={APY_INFO}
                />
                <KpiCard
                  label="Security Health Score"
                  value={
                    securityScore !== null ? `${securityScore}/100` : '—'
                  }
                  sub={
                    securityScore === null
                      ? activeWallet !== null
                        ? 'Checking approvals…'
                        : 'Enter a wallet to see your score'
                      : approvalExposure !== null
                        ? `${approvalExposure.count} active approval${approvalExposure.count === 1 ? '' : 's'} · ${mask(formatMoney(approvalExposure.atRisk))} at risk`
                        : securityScore >= 80
                          ? 'Healthy — approvals verified clean'
                          : securityScore >= 50
                            ? 'Fair — some risky approvals'
                            : 'Needs attention — many risky approvals'
                  }
                  icon={ShieldCheck}
                  action={
                    activeWallet !== null ? (
                      <button
                        onClick={handleReviewApprovals}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-bg px-3 py-1.5 text-xs font-semibold text-accent transition-colors duration-150 hover:border-accent/50 hover:text-white"
                      >
                        Review Approvals
                        <ArrowRight className="h-3.5 w-3.5" />
                      </button>
                    ) : undefined
                  }
                />
              </div>

              <div
                className="anim-view grid items-start gap-6 xl:grid-cols-[1.55fr_1fr]"
                style={{ animationDelay: '120ms' }}
              >
                <GasTracker
                  fees={live.gas}
                  live={live.gasLive}
                  cached={live.gasCached}
                />
                <section className="bento-card rounded-xl border border-line bg-surface p-6">
                  <div className="mb-4 flex items-center justify-between">
                    <h2 className="text-lg font-bold text-white">
                      Live Prices
                    </h2>
                    {live.prices ? (
                      live.pricesCached ? (
                        <Badge variant="amber">Cached · DefiLlama</Badge>
                      ) : (
                        <Badge variant="green">DefiLlama</Badge>
                      )
                    ) : (
                      <Badge variant="blue">Waiting…</Badge>
                    )}
                  </div>
                  {live.prices ? (
                    <ul className="space-y-2.5">
                      {(
                        ['BTC', 'ETH', 'BNB', 'SOL', 'USDT', 'ARB'] as const
                      )
                        .filter((s) => live.prices?.[s] !== undefined)
                        .map((s) => {
                          const change = live.changes?.[s];
                          return (
                            <li
                              key={s}
                              className="flex items-center justify-between gap-3 rounded-lg border border-line bg-bg px-4 py-3"
                            >
                              <span className="text-sm font-semibold text-white">
                                {s}{' '}
                                <span className="text-xs font-normal text-muted">
                                  {COIN_NAMES[s]}
                                </span>
                              </span>
                              <span className="text-right">
                                <span className="block font-mono font-semibold tabular-nums text-white">
                                  {mask(formatMoney(live.prices?.[s] ?? 0))}
                                </span>
                                <span
                                  className={`block font-mono text-xs tabular-nums ${
                                    change === undefined
                                      ? 'text-muted'
                                      : change >= 0
                                        ? 'text-profit'
                                        : 'text-loss'
                                  }`}
                                >
                                  {change !== undefined
                                    ? `24h ${mask(formatPct(change))}`
                                    : '—'}
                                </span>
                              </span>
                            </li>
                          );
                        })}
                    </ul>
                  ) : (
                    <div className="space-y-2.5">
                      <SkeletonRow />
                      <SkeletonRow />
                      <SkeletonRow />
                    </div>
                  )}
                </section>
              </div>
            </div>
          )}

          {view === 'crypto' && (
            <div className="space-y-6">
              <SegmentedControl
                options={
                  [
                    { id: 'portfolio', label: 'Token Portfolio' },
                    { id: 'yields', label: 'DeFi Yield & Risk' },
                  ] as const
                }
                value={cryptoTab}
                onChange={setCryptoTab}
                ariaLabel="Crypto workspace"
              />

              {tabLoading ? (
                <section className="bento-card rounded-xl border border-line bg-surface p-6">
                  <div className="space-y-2.5">
                    <SkeletonRow />
                    <SkeletonRow />
                    <SkeletonRow />
                  </div>
                </section>
              ) : cryptoTab === 'portfolio' ? (
                <PortfolioTable
                  wallet={activeWallet}
                  rows={tableRows}
                  live={live.prices !== null}
                  risks={live.approvalRisks}
                  onSelect={openTokenDrawer}
                  onConnect={() => setWalletModalOpen(true)}
                  onTryDemo={handleTryDemo}
                />
              ) : (
                <YieldGrid
                  pools={live.yields}
                  live={live.yieldsLive}
                  onSelect={openPoolDrawer}
                  onSimulate={(p) => setSimPool(p)}
                />
              )}

              <GasTracker
                fees={live.gas}
                live={live.gasLive}
                cached={live.gasCached}
              />
            </div>
          )}

          {view === 'nft' && (
            <div className="space-y-6">
              <SegmentedControl
                options={
                  [
                    { id: 'collection', label: 'My Collection' },
                    { id: 'mint', label: 'Event & Utility Mint' },
                  ] as const
                }
                value={nftTab}
                onChange={setNftTab}
                ariaLabel="NFT Hub"
              />

              {nftTab === 'collection' ? (
                <>
                  <section>
                    <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                      <h2 className="text-lg font-bold text-white">
                        My Collection
                      </h2>
                      {live.alchemyNfts !== null ? (
                        <Badge variant="green">
                          Real NFTs · Alchemy (
                          {chainIdToName(wagmiChainId) ?? 'Ethereum'})
                        </Badge>
                      ) : (
                        <Badge variant="blue">
                          Demo collection — not real NFTs
                        </Badge>
                      )}
                    </div>
                    {live.alchemyNftsLoading ? (
                      <NftGridSkeleton />
                    ) : live.alchemyNfts !== null ? (
                      live.alchemyNfts.length === 0 ? (
                        <div className="rounded-lg border border-line bg-surface p-6 text-center">
                          <p className="text-sm font-semibold text-white">
                            No NFTs in this wallet (
                            {chainIdToName(wagmiChainId) ?? 'chain ini'}).
                          </p>
                          <p className="mt-1 text-xs text-muted">
                            NFTs on other chains are not read from the active chain — switch networks in Connect Wallet.
                          </p>
                        </div>
                      ) : (
                        <NftGrid
                          items={live.alchemyNfts.map((n) => ({
                            id: `alchemy-${n.contractAddress.toLowerCase()}-${n.tokenId}`,
                            title: n.title,
                            collection: n.collection,
                            floorEth: null,
                            tokenId: n.tokenId,
                            rarityRank: 0,
                            rarityTotal: 0,
                            traits: n.traits,
                            source: 'alchemy' as const,
                            artwork: n.imageUrl ?? undefined,
                            // Aggregated mode only: the real NFT belongs
                            // to the first (connected) wallet — badge it
                            // so the grid never implies it is shared
                            // across all watched wallets.
                            ...(isAggregated && activeWallets[0]
                              ? {
                                  walletAddress: activeWallets[0].address,
                                  walletLabel: activeWallets[0].label,
                                }
                              : {}),
                          }))}
                          onSelect={openNftDrawer}
                          showWalletBadges={isAggregated}
                        />
                      )
                    ) : (
                      <NftGrid items={DEMO_NFTS} onSelect={openNftDrawer} />
                    )}
                    <p className="mt-3 text-xs text-muted">
                      {live.alchemyNfts !== null
                        ? 'Real NFTs from the connected wallet (Alchemy, active chain). Click a card for details.'
                        : 'Demo collection — generative SVG artwork. Click a card for details.'}
                    </p>
                  </section>
                  <NftLookup />
                </>
              ) : (
                <section>
                  <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                    <h2 className="text-lg font-bold text-white">
                      Event &amp; Utility Mint
                    </h2>
                    <Badge variant="blue">
                      Simulation — not a real mint
                    </Badge>
                  </div>
                  <div className="grid gap-4 md:grid-cols-2">
                    {MINT_PASSES.map((p) => (
                      <MintPassCard
                        key={p.id}
                        pass={p}
                        onPreview={handleMintPreview}
                        onMinted={(pass) =>
                          showToast(
                            `Mint simulation succeeded — 1 “${pass.title}” minted (demo, not a real NFT).`,
                            'success',
                          )
                        }
                      />
                    ))}
                  </div>
                  <p className="mt-3 text-xs text-muted">
                    Simulation — no contract, no transaction.
                  </p>
                </section>
              )}
            </div>
          )}

          {view === 'security' && (
            <div className="space-y-6">
              <SegmentedControl
                options={
                  [
                    { id: 'scan', label: 'Contract Scan' },
                    { id: 'allowances', label: 'Allowances' },
                    { id: 'decoder', label: 'Pre-Flight Tx Decoder' },
                  ] as const
                }
                value={securityTab}
                onChange={setSecurityTab}
                ariaLabel="Security tools"
              />

              {securityTab === 'scan' && <ContractScanner />}

              {securityTab === 'allowances' &&
                (activeWallet ? (
                  <ApprovalList
                    approvals={effectiveApprovals}
                    approvalsLive={effectiveApprovalsLive}
                    risks={live.approvalRisks}
                    isConnected={isConnected}
                    connectedAddress={
                      (wagmiAddress as Address | undefined) ?? null
                    }
                    onRevokeRequest={(a) => void handleRevokeRequest(a)}
                  />
                ) : (
                  <DemoEmptyState
                    onTryDemo={handleTryDemo}
                    onConnect={() => setWalletModalOpen(true)}
                    title="Approval Checker — explore without a wallet"
                  />
                ))}

              {securityTab === 'decoder' && <CalldataDecoder />}
            </div>
          )}

          {view === 'activity' && (
            <div className="space-y-6">
              <ActivityLog />
              <section className="bento-card rounded-xl border border-line bg-surface p-6">
              <h2 className="mb-1 text-base font-semibold text-white">
                History in Explorer
              </h2>
              <p className="mb-2 text-sm text-muted">
                The full history of this address lives in each chain's explorer.
              </p>
              {activeWallet ? (
                isAggregated ? (
                  <div className="space-y-5">
                    {activeWallets.map((w) => (
                      <div key={w.address}>
                        <p className="mb-1 text-sm font-semibold text-white">
                          {w.label}{' '}
                          <span className="font-mono text-xs font-normal text-muted">
                            {shortenAddress(w.address)}
                          </span>
                        </p>
                        <ul className="divide-y divide-line">
                          {explorerLinksFor(w.address)}
                        </ul>
                      </div>
                    ))}
                  </div>
                ) : (
                  <ul className="divide-y divide-line">
                    {explorerLinksFor(activeWallet)}
                  </ul>
                )
              ) : (
                <DemoEmptyState
                  onTryDemo={handleTryDemo}
                  onConnect={() => setWalletModalOpen(true)}
                  title="History in Explorer — explore without a wallet"
                />
              )}
            </section>
            </div>
          )}
        </div>

          {/* Non-custodial trust footer — bottom of the main scroll container. */}
          <footer className="mt-10 border-t border-line pt-5 text-center text-xs text-faint">
            Non-custodial · Read-only client-side architecture · Zero private keys stored
          </footer>
        </main>
      </div>

      <MobileTabBar view={view} onNavigate={setView} />

      <WalletModal
        open={walletModalOpen}
        current={activeWallet}
        onClose={() => setWalletModalOpen(false)}
        onApply={handleApplyWallet}
        onDisconnect={handleDisconnectWallet}
      />

      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        onNavigate={(v) => setView(v)}
        onInspect={(address) => {
          handleApplyWallet(address);
          setView('overview');
        }}
        onOpenSettings={() => setSettingsOpen(true)}
      />

      <SettingsDrawer
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        watchlist={watchlist}
      />

      <YieldSimulatorDrawer
        pool={simPool}
        open={simPool !== null}
        onClose={() => setSimPool(null)}
      />

      <ShareCardModal
        open={shareCardOpen}
        onClose={() => setShareCardOpen(false)}
        allocation={shareAllocation}
        totalUsd={portfolioStats.hasPrice ? portfolioStats.total : null}
        hasPrice={portfolioStats.hasPrice}
        securityScore={securityScore}
        chainCount={portfolioStats.chainCount}
        walletAddress={activeWallet}
        onNotify={(message, kind) => showToast(message, kind ?? 'info')}
      />

      <TxPreviewModal
        tx={pendingTx}
        canSend={isConnected}
        sendState={revokeSend}
        onSend={handleSendRevoke}
        onClose={() => {
          setPendingTx(null);
          setRevokeTarget(null);
          setRevokeSend({ status: 'idle' });
        }}
        onCopied={() =>
          showToast(
            'Summary copied — execute from your own wallet.',
            'success',
          )
        }
      />

      <DetailDrawer
        open={drawer !== null}
        onClose={() => setDrawer(null)}
        title={
          drawer?.kind === 'token'
            ? `${drawer.row.symbol} — ${drawer.row.name}`
            : drawer?.kind === 'pool'
              ? `${drawer.pool.protocol} — ${drawer.pool.pair}`
              : drawer?.kind === 'nft'
                ? drawer.nft.source === 'alchemy'
                  ? `${drawer.nft.title} (Real NFT)`
                  : `${drawer.nft.title} (Demo)`
                : 'Detail'
        }
      >
        {drawer?.kind === 'token' && (
          <div className="space-y-4 text-sm">
            <dl className="space-y-2.5">
              <div className="flex justify-between gap-3">
                <dt className="text-muted">Chain</dt>
                <dd className="font-medium text-white">
                  {chainInfo(drawer.row.chain).name}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-3">
                <dt className="text-muted">Contract</dt>
                <dd>
                  {drawer.row.contract ? (
                    <CopyAddressButton address={drawer.row.contract} />
                  ) : (
                    <span className="text-slate-300">
                      Native token — no contract address
                    </span>
                  )}
                </dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-muted">Balance</dt>
                <dd className="font-mono tabular-nums text-white">
                  {mask(
                    drawer.row.balance.toLocaleString('en-US', {
                      maximumFractionDigits: 6,
                    }),
                  )}{' '}
                  {drawer.row.symbol}
                </dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-muted">Price</dt>
                <dd className="font-mono tabular-nums text-white">
                  {drawer.row.priceUsd !== undefined
                    ? mask(formatMoney(drawer.row.priceUsd))
                    : '—'}
                </dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-muted">Value</dt>
                <dd className="font-mono tabular-nums text-white">
                  {drawer.row.priceUsd !== undefined
                    ? mask(
                        formatMoney(
                          drawer.row.balance * drawer.row.priceUsd,
                        ),
                      )
                    : '—'}
                </dd>
              </div>
            </dl>
            {drawer.row.walletBreakdown &&
              drawer.row.walletBreakdown.length > 1 && (
                <div>
                  <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted">
                    Held by
                  </p>
                  <ul className="space-y-1.5">
                    {drawer.row.walletBreakdown.map((h) => (
                      <li
                        key={h.walletAddress}
                        className="flex items-center justify-between gap-3 rounded-lg border border-line bg-bg px-3 py-2"
                      >
                        <span className="min-w-0 truncate text-slate-300">
                          {h.walletLabel} ·{' '}
                          {shortenAddress(h.walletAddress)}
                        </span>
                        <span className="shrink-0 font-mono tabular-nums text-white">
                          {mask(
                            h.balance.toLocaleString('en-US', {
                              maximumFractionDigits: 6,
                            }),
                          )}{' '}
                          {drawer.row.symbol}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            {drawer.row.contract && (
              <a
                href={`${chainInfo(drawer.row.chain).explorer}/token/${drawer.row.contract}`}
                target="_blank"
                rel="noreferrer"
                className="block text-center text-xs font-semibold text-accent hover:underline"
              >
                View contract in explorer ↗
              </a>
            )}
            <div className="rounded-lg border border-line bg-bg p-3.5">
              <label
                htmlFor="drawer-swap-amount"
                className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wide text-muted"
              >
                Swap simulation (not a transaction)
              </label>
              <div className="flex items-center gap-2">
                <input
                  id="drawer-swap-amount"
                  value={tokenSimAmount}
                  onChange={(e) =>
                    setTokenSimAmount(e.target.value.replace(/[^0-9.]/g, ''))
                  }
                  inputMode="decimal"
                  aria-label={`Amount of ${drawer.row.symbol}`}
                  className="min-w-0 flex-1 rounded-lg border border-line bg-surface px-2.5 py-1.5 font-mono text-sm tabular-nums text-ink focus:border-accent focus:outline-none"
                />
                <span className="font-mono text-sm text-muted">
                  {drawer.row.symbol}
                </span>
              </div>
              <p className="mt-2 font-mono text-xs tabular-nums text-slate-300">
                ≈{' '}
                {drawer.row.priceUsd !== undefined &&
                Number.parseFloat(tokenSimAmount) > 0
                  ? mask(
                      formatMoney(
                        Number.parseFloat(tokenSimAmount) *
                          drawer.row.priceUsd,
                      ),
                    )
                  : '—'}
              </p>
            </div>
          </div>
        )}

        {drawer?.kind === 'pool' && (
          <div className="space-y-4 text-sm">
            <dl className="space-y-2.5">
              <div className="flex justify-between gap-3">
                <dt className="text-muted">Chain</dt>
                <dd className="font-medium text-white">
                  {chainInfo(drawer.pool.chain).name}
                </dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-muted">APY</dt>
                <dd className="font-mono font-bold tabular-nums text-profit">
                  {drawer.pool.apy.toFixed(1)}%
                </dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-muted">TVL</dt>
                <dd className="font-mono tabular-nums text-white">
                  {formatMoneyCompact(drawer.pool.tvlUsd)}
                </dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-muted">Risk</dt>
                <dd className="font-medium capitalize text-white">
                  {drawer.pool.risk}
                </dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-muted">Category</dt>
                <dd className="font-medium capitalize text-white">
                  {drawer.pool.category}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-3">
                <dt className="text-muted">Audit</dt>
                <dd>
                  <Badge variant={poolAuditBadge(drawer.pool).variant}>
                    {poolAuditBadge(drawer.pool).label}
                  </Badge>
                </dd>
              </div>
            </dl>
            <p className="leading-relaxed text-slate-300">
              Audit summary: the badge above combines a list of major audited protocols + an APY-derived risk score — not a full audit report. High APY usually means higher risk. Always check the protocol's official audit before depositing.
            </p>
            <div className="rounded-lg border border-line bg-bg p-3.5">
              <label
                htmlFor="drawer-deposit-amount"
                className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wide text-muted"
              >
                Stake simulation (not a transaction)
              </label>
              <div className="flex items-center gap-2">
                <span className="font-mono text-sm text-muted">$</span>
                <input
                  id="drawer-deposit-amount"
                  value={poolSimAmount}
                  onChange={(e) =>
                    setPoolSimAmount(e.target.value.replace(/[^0-9.]/g, ''))
                  }
                  inputMode="decimal"
                  aria-label="Deposit amount in USD"
                  className="min-w-0 flex-1 rounded-lg border border-line bg-surface px-2.5 py-1.5 font-mono text-sm tabular-nums text-ink focus:border-accent focus:outline-none"
                />
                <select
                  value={poolSimMonths}
                  onChange={(e) =>
                    setPoolSimMonths(Number.parseInt(e.target.value, 10))
                  }
                  aria-label="Simulation duration"
                  className="rounded-lg border border-line bg-surface px-2 py-1.5 text-sm text-ink focus:border-accent focus:outline-none"
                >
                  <option value={1}>1 month</option>
                  <option value={3}>3 months</option>
                  <option value={6}>6 months</option>
                  <option value={12}>1 year</option>
                </select>
              </div>
              <p className="mt-2 font-mono text-xs tabular-nums text-slate-300">
                Estimated return:{' '}
                {Number.parseFloat(poolSimAmount) > 0 ? (
                  <b className="text-profit">
                    {formatMoney(
                      (Number.parseFloat(poolSimAmount) *
                        drawer.pool.apy) /
                        100 *
                        (poolSimMonths / 12),
                    )}
                  </b>
                ) : (
                  '—'
                )}{' '}
                · APY may change
              </p>
            </div>
          </div>
        )}

        {drawer?.kind === 'nft' && (
          <div className="space-y-4 text-sm">
            <div className="aspect-square w-full overflow-hidden rounded-lg bg-surface-2">
              <img
                src={drawer.nft.artwork ?? generativeArt(drawer.nft.id)}
                alt={drawer.nft.title}
                className="aspect-square h-full w-full object-cover"
              />
            </div>
            <p className="leading-relaxed text-slate-300">
              {drawer.nft.source === 'alchemy'
                ? 'Real NFT from the connected wallet, read via Alchemy. Floor price is not available from this API.'
                : 'Demo item — generative SVG artwork, not a real NFT. Real NFTs can be checked via "Check NFT" in the My Collection tab.'}
            </p>
            <dl className="space-y-2.5">
              <div className="flex justify-between gap-3">
                <dt className="text-muted">Collection</dt>
                <dd className="font-medium text-white">
                  {drawer.nft.collection}
                </dd>
              </div>
              {isAggregated &&
                drawer.nft.walletAddress &&
                drawer.nft.walletLabel && (
                  <div className="flex justify-between gap-3">
                    <dt className="text-muted">Owner</dt>
                    <dd className="font-medium text-white">
                      {drawer.nft.walletLabel} ·{' '}
                      {shortenAddress(drawer.nft.walletAddress)}
                    </dd>
                  </div>
                )}
              <div className="flex justify-between gap-3">
                <dt className="text-muted">Token ID</dt>
                <dd className="font-mono text-white">
                  #{drawer.nft.tokenId}
                </dd>
              </div>
              {drawer.nft.rarityTotal > 0 && (
                <div className="flex justify-between gap-3">
                  <dt className="text-muted">Rarity Rank</dt>
                  <dd className="font-mono tabular-nums text-white">
                    #{drawer.nft.rarityRank} / {drawer.nft.rarityTotal}
                  </dd>
                </div>
              )}
              <div className="flex justify-between gap-3">
                <dt className="text-muted">Floor Price</dt>
                <dd className="font-mono tabular-nums text-white">
                  {drawer.nft.floorEth === null
                    ? '—'
                    : `${drawer.nft.floorEth} ETH`}
                </dd>
              </div>
              <div>
                <dt className="mb-1.5 text-muted">Traits</dt>
                <dd className="space-y-1.5">
                  {drawer.nft.traits.map((t) => (
                    <p
                      key={t.trait}
                      className="flex justify-between gap-3 rounded-lg border border-line bg-bg px-3 py-2"
                    >
                      <span className="text-muted">{t.trait}</span>
                      <span className="text-white">{t.value}</span>
                    </p>
                  ))}
                </dd>
              </div>
            </dl>
          </div>
        )}
      </DetailDrawer>

      <Toast toast={toast} />
    </div>
  );
}
