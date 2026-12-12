import { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Download,
  FileJson,
  FileSpreadsheet,
  History,
  Trash2,
  X,
} from 'lucide-react';
import { chainInfo } from '../data';
import { buildActivityExportAmount } from '../lib/activityValue';
import { convertUsd } from '../lib/format';
import { usePrivacy } from '../lib/privacy';
import { useSettings } from '../lib/settings';
import {
  buildActivityCsv,
  buildHoldingsCsv,
  buildPortfolioJson,
  downloadBlob,
  exportDateStamp,
  type ExportActivityInput,
  type ExportHoldingInput,
} from '../lib/export';
import {
  deleteSnapshot,
  loadSnapshots,
  saveSnapshot,
  type PortfolioSnapshot,
} from '../lib/snapshots';
import SegmentedControl from './ui/SegmentedControl';
import type { PortfolioRow } from '../features/crypto/PortfolioTable';
import type { LiveTx } from '../types';
import Portal from './ui/Portal';
import { useLanguage } from '../i18n/useLanguage';

type TabId = 'export' | 'snapshots';


const KIND_LABEL: Record<LiveTx['kind'], string> = {
  transfer: 'Transfer',
  swap: 'Swap',
  approve: 'Approve',
  revoke: 'Revoke',
  mint: 'Mint',
  stake: 'Stake',
  contract: 'Contract Call',
};

/**
 * Shape one real on-chain transaction for export. Amounts are the
 * real token/native movements; the fiat value column stays empty
 * rather than inventing a historical price the app does not have.
 */
function shapeLiveActivity(tx: LiveTx): ExportActivityInput {
  const chain = chainInfo(tx.chain);
  const { asset, amount } = buildActivityExportAmount(tx, chain.nativeSymbol);
  return {
    timestampIso: tx.timestampIso,
    walletLabel: tx.walletLabel,
    chain: chain.name,
    type: KIND_LABEL[tx.kind],
    asset,
    amount,
    value: '',
    status:
      tx.status === 'success'
        ? 'Succeeded'
        : tx.status === 'failed'
          ? 'Failed'
          : 'Pending',
    txHash: tx.hash,
  };
}

interface ExportReportModalProps {
  open: boolean;
  onClose: () => void;
  /** Rows of the currently displayed scope (single or aggregated). */
  rows: PortfolioRow[];
  /** Canonical Net Worth in USD, null while no price is available. */
  netWorthUsd: number | null;
  /** "All Tracked Wallets · 3 wallets" or the single wallet label. */
  scopeLabel: string;
  isAggregated: boolean;
  watchlist: { label: string; address: string }[];
  /** Real on-chain activity for the scope; null = not fetched yet. */
  activity: readonly LiveTx[] | null;
  activityLoading: boolean;
  onNotify: (message: string, kind?: 'success' | 'info') => void;
}

/**
 * Portfolio Export & Snapshot Tracker — centered glassmorphic modal.
 * Export Data: Holdings CSV, Activity CSV, and a full JSON backup,
 * all downloaded client-side as Blobs (no server round-trip). Every
 * CSV string cell passes through the formula-injection sanitizer in
 * src/lib/export.ts. Snapshots: USD-canonical Net Worth history in
 * localStorage (cap 30), rendered in the active display currency
 * with a live delta against the current Net Worth.
 */
export default function ExportReportModal({
  open,
  onClose,
  rows,
  netWorthUsd,
  scopeLabel,
  isAggregated,
  watchlist,
  activity,
  activityLoading,
  onNotify,
}: ExportReportModalProps) {
  const { t, lang } = useLanguage();
  const { privateMode } = usePrivacy();
  const { settings, fxRates, formatMoney } = useSettings();
  const [tab, setTab] = useState<TabId>('export');
  /**
   * Snapshots, loaded once at mount. This modal is the only writer
   * of the snapshots key, and every save/delete updates this state
   * directly, so no reload effect is needed.
   */
  const [snapshots, setSnapshots] = useState<PortfolioSnapshot[]>(() =>
    loadSnapshots(),
  );
  /** Which file was just downloaded ("holdings" | "activity" | "json"). */
  const [downloaded, setDownloaded] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent): void {
      if (e.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const currency = settings.baseCurrency;
  const dateLocale = lang === 'id' ? 'id-ID' : 'en-GB';
  const tabs = [
    { id: 'export', label: t('app.export.tabExport') },
    { id: 'snapshots', label: t('app.export.tabSnapshots') },
  ] as const;

  /**
   * Holdings shaped for export. In aggregated mode each wallet's
   * share is its own row (own wallet label, balance, and value), so
   * the breakdown is preserved instead of collapsing into one
   * merged line. Values are converted to the active display
   * currency; USD-canonical values ride along for the JSON backup.
   */
  const exportHoldings = useMemo<ExportHoldingInput[]>(() => {
    const out: ExportHoldingInput[] = [];
    for (const r of rows) {
      const chainName = chainInfo(r.chain).name;
      const unitPrice =
        r.priceUsd !== undefined
          ? convertUsd(r.priceUsd, currency, fxRates)
          : undefined;
      if (isAggregated && r.walletBreakdown && r.walletBreakdown.length > 0) {
        for (const h of r.walletBreakdown) {
          const valueUsd =
            r.priceUsd !== undefined ? h.balance * r.priceUsd : undefined;
          out.push({
            walletLabel: h.walletLabel,
            chain: chainName,
            name: r.name,
            symbol: r.symbol,
            contract: r.contract ?? 'Native',
            balance: h.balance,
            unitPrice,
            totalValue:
              valueUsd !== undefined
                ? convertUsd(valueUsd, currency, fxRates)
                : undefined,
            unitPriceUsd: r.priceUsd,
            totalValueUsd: valueUsd,
            change24h: r.change24h,
          });
        }
      } else {
        const valueUsd =
          r.priceUsd !== undefined ? r.balance * r.priceUsd : undefined;
        out.push({
          walletLabel: scopeLabel,
          chain: chainName,
          name: r.name,
          symbol: r.symbol,
          contract: r.contract ?? 'Native',
          balance: r.balance,
          unitPrice,
          totalValue:
            valueUsd !== undefined
              ? convertUsd(valueUsd, currency, fxRates)
              : undefined,
          unitPriceUsd: r.priceUsd,
          totalValueUsd: valueUsd,
          change24h: r.change24h,
        });
      }
    }
    return out;
  }, [rows, isAggregated, scopeLabel, currency, fxRates]);

  const exportActivity = useMemo(
    () => (activity ?? []).map(shapeLiveActivity),
    [activity],
  );

  function markDownloaded(key: string, filename: string): void {
    setDownloaded(key);
    onNotify(t('app.export.downloadedToast', { filename }), 'success');
    window.setTimeout(
      () => setDownloaded((d) => (d === key ? null : d)),
      3000,
    );
  }

  function handleDownloadHoldings(): void {
    try {
      const filename = `trashgod-holdings-${exportDateStamp()}.csv`;
      downloadBlob(
        filename,
        buildHoldingsCsv(exportHoldings, currency),
        'text/csv',
      );
      markDownloaded('holdings', filename);
    } catch {
      onNotify(t('app.export.holdingsFailed'));
    }
  }

  function handleDownloadActivity(): void {
    try {
      const filename = `trashgod-activity-${exportDateStamp()}.csv`;
      downloadBlob(
        filename,
        buildActivityCsv(exportActivity),
        'text/csv',
      );
      markDownloaded('activity', filename);
    } catch {
      onNotify(t('app.export.activityFailed'));
    }
  }

  function handleDownloadJson(): void {
    try {
      const filename = `trashgod-portfolio-${exportDateStamp()}.json`;
      downloadBlob(
        filename,
        buildPortfolioJson({
          exportedAt: new Date().toISOString(),
          scopeLabel,
          baseCurrency: currency,
          holdings: exportHoldings,
          activity: exportActivity,
          preferences: {
            baseCurrency: settings.baseCurrency,
            dustThreshold: settings.dustThreshold,
            refreshInterval: settings.refreshInterval,
            watchlist,
          },
        }),
        'application/json',
      );
      markDownloaded('json', filename);
    } catch {
      onNotify(t('app.export.jsonFailed'));
    }
  }

  function handleSaveSnapshot(): void {
    if (netWorthUsd === null) return;
    const topHoldings = rows
      .map((r) => ({
        symbol: r.symbol,
        valueUsd: r.priceUsd !== undefined ? r.balance * r.priceUsd : 0,
      }))
      .filter((h) => h.valueUsd > 0)
      .sort((a, b) => b.valueUsd - a.valueUsd)
      .slice(0, 3);
    setSnapshots(
      saveSnapshot({
        savedAt: new Date().toISOString(),
        scopeLabel,
        netWorthUsd,
        assetCount: rows.length,
        topHoldings,
      }),
    );
    onNotify(t('app.export.snapshotSaved'), 'success');
  }

  function handleDeleteSnapshot(id: string): void {
    setSnapshots(deleteSnapshot(id));
    onNotify(t('app.export.snapshotDeleted'));
  }

  if (!open) return null;
  return (
    <Portal>
    <div
      className="anim-fade fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label={t('app.export.dialogAria')}
    >
      <button
        aria-label={t('common.close')}
        onClick={onClose}
        className="absolute inset-0 bg-black/70 backdrop-blur-sm"
      />
      <div className="anim-view relative w-full max-w-xl overflow-hidden rounded-xl border border-line bg-surface-solid shadow-2xl shadow-black/60">
        <div className="flex h-16 flex-none items-center justify-between border-b border-line px-5">
          <h2 className="flex items-center gap-2 text-base font-bold text-white">
            <Download className="h-5 w-5 text-accent-2" />
            {t('app.export.title')}
          </h2>
          <button
            onClick={onClose}
            aria-label={t('common.close')}
            className="rounded-lg p-2 text-muted hover:bg-surface-2 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-4 p-5">
          <SegmentedControl
            options={tabs}
            value={tab}
            onChange={setTab}
            ariaLabel={t('app.export.tabsAria')}
          />

          {tab === 'export' && (
            <div className="space-y-3">
              <p className="text-sm text-muted">
                {t('app.export.scopeLabel')}{' '}
                <span className="font-medium text-slate-300">{scopeLabel}</span>
                {' · '}
                {t(
                  exportHoldings.length === 1
                    ? 'app.export.holdingCountOne'
                    : 'app.export.holdingCountMany',
                  { count: exportHoldings.length },
                )}
                {' · '}
                {t('app.export.valuesIn', { currency })}
                {isAggregated && t('app.export.aggregatedNote')}
              </p>

              {privateMode && (
                <p className="rounded-lg border border-amber/30 bg-amber/10 px-3.5 py-2.5 text-xs leading-relaxed text-amber-200/90">
                  {t('app.export.privacyWarning')}
                </p>
              )}

              {exportHoldings.length === 0 ? (
                <p className="py-6 text-center text-sm text-muted">
                  {t('app.export.noHoldings')}
                </p>
              ) : (
                <>
                  <ExportRow
                    icon={FileSpreadsheet}
                    title={t('app.export.holdingsCsvTitle')}
                    description={t('app.export.holdingsCsvDesc', { currency })}
                    filename={`trashgod-holdings-${exportDateStamp()}.csv`}
                    downloaded={downloaded === 'holdings'}
                    onDownload={handleDownloadHoldings}
                  />
                  <ExportRow
                    icon={FileSpreadsheet}
                    title={t('app.export.activityCsvTitle')}
                    description={t('app.export.activityCsvDesc')}
                    filename={`trashgod-activity-${exportDateStamp()}.csv`}
                    downloaded={downloaded === 'activity'}
                    onDownload={handleDownloadActivity}
                  />
                  <ExportRow
                    icon={FileJson}
                    title={t('app.export.jsonTitle')}
                    description={t('app.export.jsonDesc')}
                    filename={`trashgod-portfolio-${exportDateStamp()}.json`}
                    downloaded={downloaded === 'json'}
                    onDownload={handleDownloadJson}
                  />
                </>
              )}

              <p className="text-xs leading-relaxed text-faint">
                {t('app.export.activityNote')}
                {activityLoading && activity === null
                  ? t('app.export.activityLoadingNote')
                  : activity !== null && activity.length === 0
                    ? t('app.export.activityEmptyNote')
                    : ''}
                {t('app.export.csvSanitized')}
              </p>
            </div>
          )}

          {tab === 'snapshots' && (
            <div className="space-y-3">
              <p className="text-sm text-muted">
                {t('app.export.snapshotsIntro', { currency })}
              </p>

              <button
                onClick={handleSaveSnapshot}
                disabled={netWorthUsd === null}
                className="flex w-full items-center justify-center gap-2 rounded-lg bg-accent px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-accent/90 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <History className="h-4 w-4" />
                {t('app.export.saveSnapshot')}
              </button>
              {netWorthUsd === null && (
                <p className="text-center text-xs text-muted">
                  {t('app.export.noNetWorth')}
                </p>
              )}

              {snapshots.length === 0 ? (
                <p className="py-6 text-center text-sm text-muted">
                  {t('app.export.noSnapshots')}
                </p>
              ) : (
                <ul className="divide-y divide-line rounded-lg border border-line bg-bg">
                  {snapshots.map((s) => {
                    const delta =
                      netWorthUsd !== null
                        ? netWorthUsd - s.netWorthUsd
                        : null;
                    const pct =
                      delta !== null && s.netWorthUsd > 0
                        ? (delta / s.netWorthUsd) * 100
                        : null;
                    return (
                      <li key={s.id} className="px-4 py-3.5">
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-white">
                              {new Date(s.savedAt).toLocaleString(dateLocale, {
                                day: 'numeric',
                                month: 'short',
                                year: 'numeric',
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </p>
                            <p className="mt-0.5 truncate text-xs text-muted">
                              {s.scopeLabel} ·{' '}
                              {t(
                                s.assetCount === 1
                                  ? 'app.export.assetCountOne'
                                  : 'app.export.assetCountMany',
                                { count: s.assetCount },
                              )}
                              {s.topHoldings.length > 0 &&
                                ` · ${t('app.export.topHoldings', {
                                  holdings: s.topHoldings
                                    .map(
                                      (h) =>
                                        `${h.symbol} ${formatMoney(h.valueUsd)}`,
                                    )
                                    .join(' · '),
                                })}`}
                            </p>
                          </div>
                          <button
                            onClick={() => handleDeleteSnapshot(s.id)}
                            aria-label={t('app.export.deleteSnapshotAria', {
                              date: new Date(s.savedAt).toLocaleString(
                                dateLocale,
                              ),
                            })}
                            title={t('app.export.deleteSnapshotTitle')}
                            className="shrink-0 rounded-lg p-2 text-muted transition-colors hover:bg-surface-2 hover:text-white"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                        <div className="mt-1.5 flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
                          <span className="font-mono text-sm font-semibold tabular-nums text-white">
                            {formatMoney(s.netWorthUsd)}
                          </span>
                          {delta !== null && pct !== null && (
                            <span
                              className={`font-mono text-xs tabular-nums ${
                                delta >= 0 ? 'text-profit' : 'text-loss'
                              }`}
                            >
                              {delta >= 0
                                ? `+${formatMoney(delta)}`
                                : formatMoney(delta)}{' '}
                              {t('app.export.vsNow', {
                                pct: `${delta >= 0 ? '+' : ''}${pct.toFixed(2)}`,
                              })}
                            </span>
                          )}
                          {delta === null && (
                            <span className="font-mono text-xs tabular-nums text-muted">
                              {t('app.export.noLiveCompare')}
                            </span>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
              {snapshots.length > 0 && (
                <p className="text-xs text-faint">
                  {t('app.export.snapshotCap')}
                </p>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
    </Portal>
  );
}

function ExportRow({
  icon: Icon,
  title,
  description,
  filename,
  downloaded,
  onDownload,
}: {
  icon: typeof FileSpreadsheet;
  title: string;
  description: string;
  filename: string;
  downloaded: boolean;
  onDownload: () => void;
}) {
  const { t } = useLanguage();
  return (
    <div className="flex items-center justify-between gap-3 rounded-lg border border-line bg-bg px-4 py-3.5">
      <div className="flex min-w-0 items-start gap-3">
        <Icon className="mt-0.5 h-5 w-5 shrink-0 text-accent-2" />
        <div className="min-w-0">
          <p className="text-sm font-semibold text-white">{title}</p>
          <p className="mt-0.5 text-xs leading-relaxed text-muted">
            {description}
          </p>
          <p className="mt-0.5 truncate font-mono text-[11px] text-faint">
            {filename}
          </p>
        </div>
      </div>
      <button
        onClick={onDownload}
        aria-label={t('app.export.downloadAria', { title })}
        className={`flex shrink-0 items-center gap-2 rounded-lg px-3.5 py-2 text-sm font-semibold transition-colors ${
          downloaded
            ? 'bg-profit/15 text-profit'
            : 'border border-line bg-surface text-ink hover:border-white/15 hover:text-white'
        }`}
      >
        {downloaded ? (
          <>
            <Check className="h-4 w-4" />
            {t('app.export.downloaded')}
          </>
        ) : (
          <>
            <Download className="h-4 w-4" />
            {t('app.export.download')}
          </>
        )}
      </button>
    </div>
  );
}
