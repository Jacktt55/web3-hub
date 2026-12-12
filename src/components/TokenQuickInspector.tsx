import { useMemo, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { chainInfo } from '../data';
import { formatDateTime, formatPct, shortenAddress } from '../lib/format';
import { tokenColor } from '../lib/tokenColors';
import { useSettings } from '../lib/settings';
import {
  historySourceLabel,
  type HistorySource,
} from '../lib/blockscout';
import { usePrivacy } from '../lib/privacy';
import { coinKeyForToken, type ChartRange } from '../lib/tokenChart';
import type { PortfolioRow } from '../features/crypto/PortfolioTable';
import type { ChainId, LiveTx } from '../types';
import Badge from './ui/Badge';
import CopyAddressButton from './ui/CopyAddressButton';
import TokenPriceChart from './TokenPriceChart';
import { useLanguage } from '../i18n/useLanguage';
import type { TranslationKey } from '../i18n/translations';
import type { LiveTxKind } from '../types';

const TX_KIND_KEY: Record<LiveTxKind, TranslationKey> = {
  transfer: 'misc.inspector.txTransfer',
  swap: 'misc.inspector.txSwap',
  approve: 'misc.inspector.txApprove',
  revoke: 'misc.inspector.txRevoke',
  mint: 'misc.inspector.txMint',
  stake: 'misc.inspector.txStake',
  contract: 'misc.inspector.contractCall',
};

const TX_STATUS_KEY: Record<LiveTx['status'], TranslationKey> = {
  success: 'misc.inspector.statusSuccess',
  failed: 'misc.inspector.statusFailed',
  pending: 'misc.inspector.statusPending',
};

interface TokenQuickInspectorProps {
  /** The clicked row — defines the token, chain, and chart market. */
  row: PortfolioRow;
  /** All portfolio rows — the inspector groups the same symbol across chains. */
  allRows: readonly PortfolioRow[];
  /** True when "All Tracked Wallets" mode is active. */
  isAggregated: boolean;
  /** Live on-chain activity for the active wallet(s); null = not fetched yet. */
  activity: readonly LiveTx[] | null;
  activityLoading: boolean;
  /** Data source for the activity rows (drives the "Live · …" label). */
  activitySource?: HistorySource;
  /** Swap-simulation amount (owned by the parent, like the old drawer). */
  simAmount: string;
  onSimAmountChange: (value: string) => void;
}

interface ChainGroup {
  chain: ChainId;
  row: PortfolioRow;
  balance: number;
  value: number;
}

/**
 * Token Quick Inspector — the token detail drawer, rebuilt on the
 * unified multi-chain / multi-wallet asset model. Header with live
 * price, an interactive DefiLlama price-history chart with pointer
 * scrubbing, per-chain allocation bars with expandable per-wallet
 * breakdowns, contract + explorer links, and a symbol-filtered
 * list of the wallet's real on-chain transactions.
 */
export default function TokenQuickInspector({
  row,
  allRows,
  isAggregated,
  activity,
  activityLoading,
  activitySource,
  simAmount,
  onSimAmountChange,
}: TokenQuickInspectorProps) {
  const { t } = useLanguage();
  const { formatMoney } = useSettings();
  const { mask } = usePrivacy();
  const [chartRange, setChartRange] = useState<ChartRange>('24H');
  const [expandedChain, setExpandedChain] = useState<ChainId | null>(
    row.chain,
  );

  const coinKey = useMemo(
    () =>
      coinKeyForToken({
        symbol: row.symbol,
        chain: row.chain,
        isNative: row.isNative,
        contract: row.contract,
      }),
    [row],
  );

  /**
   * Same symbol across every chain it lives on — one row per chain
   * in the data model (holdings are deduped by the canonical key
   * `${chain}:${native ? 'native' : contract}`), so grouping by
   * symbol can never merge two different contracts on one chain.
   */
  const chainGroups = useMemo<ChainGroup[]>(() => {
    const groups = new Map<ChainId, ChainGroup>();
    for (const r of allRows) {
      if (r.symbol !== row.symbol) continue;
      const value =
        r.priceUsd !== undefined ? r.balance * r.priceUsd : 0;
      const prev = groups.get(r.chain);
      if (prev) {
        prev.balance += r.balance;
        prev.value += value;
      } else {
        groups.set(r.chain, {
          chain: r.chain,
          row: r,
          balance: r.balance,
          value,
        });
      }
    }
    return [...groups.values()].sort((a, b) => b.value - a.value);
  }, [allRows, row.symbol]);

  const combinedBalance = chainGroups.reduce(
    (s, g) => s + g.balance,
    0,
  );
  const combinedValue = chainGroups.reduce((s, g) => s + g.value, 0);
  const chain = chainInfo(row.chain);

  /**
   * Real transactions touching this token: token-transfer symbol
   * match, or native-value transfers on the token's own chain for
   * native assets. No match = honest empty state, never invented rows.
   */
  const tokenActivity = useMemo(() => {
    if (!activity) return [];
    return activity
      .filter(
        (tx) =>
          tx.tokenSymbols.some(
            (s) => s.toUpperCase() === row.symbol.toUpperCase(),
          ) ||
          (row.isNative && tx.chain === row.chain && tx.valueWei > 0n),
      )
      .slice(0, 5);
  }, [activity, row.symbol, row.isNative, row.chain]);

  return (
    <div className="space-y-6 text-sm">
      {/* ---- Header: identity, live price, combined holding ---- */}
      <div>
        <div className="flex items-start justify-between gap-3">
          <span className="flex min-w-0 items-center gap-3">
            <span
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-sm font-bold text-white"
              style={{
                backgroundColor: tokenColor(row.symbol, chain.color),
              }}
            >
              {row.symbol.slice(0, 2)}
            </span>
            <span className="min-w-0">
              <span className="block truncate text-base font-bold text-white">
                {row.name}
              </span>
              <span className="mt-0.5 flex flex-wrap items-center gap-1.5">
                <span className="font-mono text-xs text-muted">
                  {row.symbol}
                </span>
                <span className="inline-flex items-center gap-1 rounded-full border border-line bg-bg px-2 py-0.5 text-[10px] font-medium text-muted">
                  <i
                    className="h-1.5 w-1.5 rounded-full"
                    style={{ backgroundColor: chain.color }}
                  />
                  {chain.name}
                </span>
              </span>
            </span>
          </span>
          <span className="shrink-0 text-right">
            <span className="block font-mono text-lg font-bold tabular-nums text-white">
              {row.priceUsd !== undefined
                ? mask(formatMoney(row.priceUsd))
                : '—'}
            </span>
            {row.change24h !== undefined && (
              <span
                className={`mt-0.5 inline-block rounded-full px-2 py-0.5 font-mono text-[11px] font-semibold tabular-nums ${
                  row.change24h >= 0
                    ? 'bg-profit/10 text-profit'
                    : 'bg-loss/10 text-loss'
                }`}
              >
                {formatPct(row.change24h)} · 24h
              </span>
            )}
          </span>
        </div>
        <dl className="mt-4 space-y-2.5 border-t border-line pt-4">
          <div className="flex justify-between gap-3">
            <dt className="text-muted">{t('misc.inspector.combinedBalance')}</dt>
            <dd className="font-mono tabular-nums text-white">
              {mask(
                combinedBalance.toLocaleString('en-US', {
                  maximumFractionDigits: 6,
                }),
              )}{' '}
              {row.symbol}
            </dd>
          </div>
          <div className="flex justify-between gap-3">
            <dt className="text-muted">{t('misc.inspector.combinedValue')}</dt>
            <dd className="font-mono tabular-nums text-white">
              {combinedValue > 0 ? mask(formatMoney(combinedValue)) : '—'}
            </dd>
          </div>
        </dl>
      </div>

      {/* ---- Price history ---- */}
      <section>
        <h3 className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-muted">
          {t('misc.inspector.priceHistory')}
        </h3>
        <TokenPriceChart
          key={`${coinKey ?? 'no-key'}-${chartRange}`}
          coinKey={coinKey}
          range={chartRange}
          onRangeChange={setChartRange}
          currentPrice={row.priceUsd}
          change24h={row.change24h}
          formatPrice={formatMoney}
          symbol={row.symbol}
        />
        <p className="mt-1.5 text-xs text-muted">
          {t('misc.inspector.priceHistoryFor', {
            symbol: row.symbol,
            chain: chain.name,
          })}
        </p>
      </section>

      {/* ---- Allocation by chain ---- */}
      <section>
        <h3 className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-muted">
          {t('misc.inspector.allocationByChain')}
        </h3>
        <ul className="space-y-2">
          {chainGroups.map((g) => {
            const gChain = chainInfo(g.chain);
            const pct =
              combinedValue > 0 ? (g.value / combinedValue) * 100 : 0;
            const breakdown = g.row.walletBreakdown;
            const expandable =
              isAggregated && breakdown !== undefined && breakdown.length > 1;
            const expanded = expandedChain === g.chain;
            const body = (
              <>
                <span className="flex min-w-0 items-center gap-2">
                  <i
                    className="h-2 w-2 shrink-0 rounded-full"
                    style={{ backgroundColor: gChain.color }}
                  />
                  <span className="truncate font-medium text-white">
                    {gChain.name}
                  </span>
                  <span className="shrink-0 font-mono text-xs tabular-nums text-muted">
                    {pct.toFixed(1)}%
                  </span>
                </span>
                <span className="shrink-0 text-right">
                  <span className="block font-mono text-xs tabular-nums text-white">
                    {g.value > 0 ? mask(formatMoney(g.value)) : '—'}
                  </span>
                  <span className="block font-mono text-[11px] tabular-nums text-muted">
                    {mask(
                      g.balance.toLocaleString('en-US', {
                        maximumFractionDigits: 4,
                      }),
                    )}{' '}
                    {row.symbol}
                  </span>
                </span>
              </>
            );
            return (
              <li
                key={g.chain}
                className="overflow-hidden rounded-lg border border-line bg-bg"
              >
                {expandable ? (
                  <button
                    onClick={() =>
                      setExpandedChain(expanded ? null : g.chain)
                    }
                    aria-expanded={expanded}
                    aria-label={t(
                      expanded
                        ? 'misc.inspector.collapseBreakdown'
                        : 'misc.inspector.expandBreakdown',
                      { chain: gChain.name },
                    )}
                    className="flex w-full cursor-pointer items-center justify-between gap-3 px-3 py-2.5 text-left transition-colors duration-150 hover:bg-white/[0.04]"
                  >
                    {body}
                    <ChevronDown
                      className={`h-4 w-4 shrink-0 text-muted transition-transform duration-150 ${
                        expanded ? 'rotate-180' : ''
                      }`}
                    />
                  </button>
                ) : (
                  <div className="flex items-center justify-between gap-3 px-3 py-2.5">
                    {body}
                  </div>
                )}
                <div
                  className="h-1 w-full bg-surface-2"
                  aria-hidden="true"
                >
                  <span
                    className="block h-full rounded-full"
                    style={{
                      width: `${Math.max(pct, pct > 0 ? 2 : 0)}%`,
                      backgroundColor: gChain.color,
                    }}
                  />
                </div>
                {expandable && expanded && (
                  <ul className="space-y-1.5 border-t border-line px-3 py-2.5">
                    {breakdown.map((h) => (
                      <li
                        key={h.walletAddress}
                        className="flex items-center justify-between gap-3"
                      >
                        <span className="min-w-0 truncate text-xs text-slate-300">
                          {h.walletLabel} ·{' '}
                          {shortenAddress(h.walletAddress)}
                        </span>
                        <span className="shrink-0 font-mono text-xs tabular-nums text-white">
                          {mask(
                            h.balance.toLocaleString('en-US', {
                              maximumFractionDigits: 6,
                            }),
                          )}{' '}
                          {row.symbol}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            );
          })}
        </ul>
      </section>

      {/* ---- Contract ---- */}
      <section>
        <h3 className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-muted">
          {t('misc.inspector.contract')}
        </h3>
        <ul className="space-y-2">
          {chainGroups.map((g) => {
            const gChain = chainInfo(g.chain);
            const explorerHost = new URL(gChain.explorer).hostname;
            return (
              <li
                key={g.chain}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line bg-bg px-3 py-2.5"
              >
                <span className="flex min-w-0 items-center gap-2">
                  <i
                    className="h-2 w-2 shrink-0 rounded-full"
                    style={{ backgroundColor: gChain.color }}
                  />
                  <span className="text-xs font-medium text-white">
                    {gChain.name}
                  </span>
                </span>
                <span className="flex flex-wrap items-center gap-2">
                  {g.row.contract ? (
                    <>
                      <CopyAddressButton address={g.row.contract} />
                      <a
                        href={`${gChain.explorer}/token/${g.row.contract}`}
                        target="_blank"
                        rel="noreferrer"
                        className="text-xs font-semibold text-accent hover:underline"
                      >
                        {t('misc.inspector.viewOnHost', {
                          host: explorerHost,
                        })}
                      </a>
                    </>
                  ) : (
                    <>
                      <span className="text-xs text-slate-300">
                        {t('misc.inspector.nativeGasAsset')}
                      </span>
                      <a
                        href={gChain.explorer}
                        target="_blank"
                        rel="noreferrer"
                        className="text-xs font-semibold text-accent hover:underline"
                      >
                        {t('misc.inspector.openHost', {
                          host: explorerHost,
                        })}
                      </a>
                    </>
                  )}
                </span>
              </li>
            );
          })}
        </ul>
      </section>

      {/* ---- Recent activity (real on-chain transactions) ---- */}
      <section>
        <div className="mb-2 flex items-center justify-between gap-2">
          <h3 className="text-[11px] font-semibold uppercase tracking-wide text-muted">
            {t('misc.inspector.recentActivity')}
          </h3>
          <span className="text-xs text-muted">
            {historySourceLabel(activitySource)}
          </span>
        </div>
        {activityLoading && activity === null ? (
          <p className="rounded-lg border border-line bg-bg px-3 py-3 text-xs text-muted">
            {t('misc.inspector.loadingActivity')}
          </p>
        ) : tokenActivity.length === 0 ? (
          <p className="rounded-lg border border-line bg-bg px-3 py-3 text-xs text-muted">
            {t('misc.inspector.noRecentTx', { symbol: row.symbol })}
          </p>
        ) : (
          <ul className="space-y-1.5">
            {tokenActivity.map((tx) => {
              const txChain = chainInfo(tx.chain);
              return (
                <li
                  key={`${tx.chain}:${tx.hash}`}
                  className="flex items-center justify-between gap-3 rounded-lg border border-line bg-bg px-3 py-2.5"
                >
                  <span className="min-w-0">
                    <a
                      href={`${txChain.explorer}/tx/${tx.hash}`}
                      target="_blank"
                      rel="noreferrer"
                      className="block truncate text-xs font-medium text-white hover:underline"
                    >
                      {t(TX_KIND_KEY[tx.kind])}
                      {tx.method && tx.kind !== 'transfer'
                        ? ` · ${tx.method}`
                        : ''}
                    </a>
                    <span className="mt-0.5 block text-[11px] text-muted">
                      {txChain.name} · {formatDateTime(tx.timestampIso)}
                      {isAggregated ? ` · ${tx.walletLabel}` : ''}
                    </span>
                  </span>
                  <Badge
                    variant={
                      tx.status === 'success'
                        ? 'green'
                        : tx.status === 'pending'
                          ? 'amber'
                          : 'red'
                    }
                  >
                    {t(TX_STATUS_KEY[tx.status])}
                  </Badge>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* ---- Swap simulation (kept from the previous drawer) ---- */}
      <div className="rounded-lg border border-line bg-bg p-3.5">
        <label
          htmlFor="inspector-swap-amount"
          className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wide text-muted"
        >
          {t('misc.inspector.swapSimulation')}
        </label>
        <div className="flex items-center gap-2">
          <input
            id="inspector-swap-amount"
            value={simAmount}
            onChange={(e) =>
              onSimAmountChange(e.target.value.replace(/[^0-9.]/g, ''))
            }
            inputMode="decimal"
            aria-label={t('misc.inspector.amountOf', { symbol: row.symbol })}
            className="min-w-0 flex-1 rounded-lg border border-line bg-surface px-2.5 py-1.5 font-mono text-sm tabular-nums text-ink focus:border-accent focus:outline-none"
          />
          <span className="font-mono text-sm text-muted">{row.symbol}</span>
        </div>
        <p className="mt-2 font-mono text-xs tabular-nums text-slate-300">
          ≈{' '}
          {row.priceUsd !== undefined &&
          Number.parseFloat(simAmount) > 0
            ? mask(
                formatMoney(
                  Number.parseFloat(simAmount) * row.priceUsd,
                ),
              )
            : '—'}
        </p>
      </div>
    </div>
  );
}
