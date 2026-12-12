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
import { DEMO_ACTIVITY, type DemoActivity } from '../data/activity';
import { chainInfo } from '../data';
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

type TabId = 'export' | 'snapshots';

const TABS = [
  { id: 'export', label: 'Export Data' },
  { id: 'snapshots', label: 'Portfolio Snapshots' },
] as const;

/** Token symbols the demo activity parser recognises in summaries. */
const KNOWN_SYMBOLS = ['ETH', 'WETH', 'BNB', 'USDC', 'USDT', 'ARB', 'SOL', 'BTC'];

const STATUS_LABEL: Record<DemoActivity['status'], string> = {
  success: 'Succeeded',
  pending: 'Pending',
  failed: 'Failed',
};

/**
 * Shape one demo activity row for export. The demo log has no wallet
 * or chain attribution and its timestamps are display strings, so:
 * - wallet label is the honest "Demo data",
 * - chain stays empty (never guessed from a protocol name),
 * - the display time is parsed to ISO when possible, else empty,
 * - the tx hash is the demo log's own hash (invented rows, not real
 *   transactions) — exported as-is, never replaced.
 */
function parseDemoActivity(a: DemoActivity): ExportActivityInput {
  const parsed = new Date(a.time);
  const asset =
    KNOWN_SYMBOLS.find((s) => new RegExp(`\\b${s}\\b`).test(a.summary)) ??
    '';
  const amountMatch = a.summary.match(/(?:Swap|Stake)\s+([\d,.]+)\s+([A-Z]{2,6})/);
  return {
    timestampIso: Number.isNaN(parsed.getTime())
      ? ''
      : parsed.toISOString(),
    walletLabel: 'Demo data',
    chain: '',
    type: a.kind,
    asset,
    amount: amountMatch ? `${amountMatch[1]} ${amountMatch[2]}` : '',
    value: a.value,
    status: STATUS_LABEL[a.status],
    txHash: a.hash,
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
  onNotify,
}: ExportReportModalProps) {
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
    () => DEMO_ACTIVITY.map(parseDemoActivity),
    [],
  );

  function markDownloaded(key: string, filename: string): void {
    setDownloaded(key);
    onNotify(`${filename} downloaded.`, 'success');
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
      onNotify('Holdings download failed — try again.');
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
      onNotify('Activity download failed — try again.');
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
          activityIsDemo: true,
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
      onNotify('JSON backup download failed — try again.');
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
    onNotify('Snapshot saved.', 'success');
  }

  function handleDeleteSnapshot(id: string): void {
    setSnapshots(deleteSnapshot(id));
    onNotify('Snapshot deleted.');
  }

  if (!open) return null;
  return (
    <div
      className="anim-fade fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Export portfolio report"
    >
      <button
        aria-label="Close"
        onClick={onClose}
        className="absolute inset-0 bg-black/70 backdrop-blur-sm"
      />
      <div className="anim-view relative w-full max-w-xl overflow-hidden rounded-xl border border-line bg-surface-solid shadow-2xl shadow-black/60">
        <div className="flex h-16 flex-none items-center justify-between border-b border-line px-5">
          <h2 className="flex items-center gap-2 text-base font-bold text-white">
            <Download className="h-5 w-5 text-accent-2" />
            Export Portfolio Report
          </h2>
          <button
            onClick={onClose}
            aria-label="Close"
            className="rounded-lg p-2 text-muted hover:bg-surface-2 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-4 p-5">
          <SegmentedControl
            options={TABS}
            value={tab}
            onChange={setTab}
            ariaLabel="Export report tabs"
          />

          {tab === 'export' && (
            <div className="space-y-3">
              <p className="text-sm text-muted">
                Scope: <span className="font-medium text-slate-300">{scopeLabel}</span>
                {' · '}
                {exportHoldings.length} holding{exportHoldings.length === 1 ? '' : 's'}
                {' · values in '}
                {currency}
                {isAggregated &&
                  ' — each wallet’s share is its own row.'}
              </p>

              {privateMode && (
                <p className="rounded-lg border border-amber/30 bg-amber/10 px-3.5 py-2.5 text-xs leading-relaxed text-amber-200/90">
                  Privacy Mode is on — exported files contain unmasked
                  figures. Masking only affects what you see on screen,
                  not what is written to files.
                </p>
              )}

              {exportHoldings.length === 0 ? (
                <p className="py-6 text-center text-sm text-muted">
                  No holdings to export — enter a wallet first.
                </p>
              ) : (
                <>
                  <ExportRow
                    icon={FileSpreadsheet}
                    title="Holdings CSV"
                    description={`Wallet, chain, token, contract, balance, price, value (${currency}), 24h change`}
                    filename={`trashgod-holdings-${exportDateStamp()}.csv`}
                    downloaded={downloaded === 'holdings'}
                    onDownload={handleDownloadHoldings}
                  />
                  <ExportRow
                    icon={FileSpreadsheet}
                    title="Activity CSV"
                    description="Demo activity log — timestamp, wallet, chain, type, asset, amount, value, status, tx hash"
                    filename={`trashgod-activity-${exportDateStamp()}.csv`}
                    downloaded={downloaded === 'activity'}
                    onDownload={handleDownloadActivity}
                  />
                  <ExportRow
                    icon={FileJson}
                    title="Full JSON Backup"
                    description="Holdings, activity, and preferences. No private keys, seed phrases, or secrets — TrashGod Vault never stores them."
                    filename={`trashgod-portfolio-${exportDateStamp()}.json`}
                    downloaded={downloaded === 'json'}
                    onDownload={handleDownloadJson}
                  />
                </>
              )}

              <p className="text-xs leading-relaxed text-faint">
                Activity is demo data — the log has no chain or wallet
                attribution, so those cells stay empty, and its tx hashes
                are the demo log’s own. CSV cells are sanitized against
                spreadsheet formula injection.
              </p>
            </div>
          )}

          {tab === 'snapshots' && (
            <div className="space-y-3">
              <p className="text-sm text-muted">
                Snapshots store Net Worth in USD, so currency changes never
                distort history. Values below are converted to your current
                display currency ({currency}).
              </p>

              <button
                onClick={handleSaveSnapshot}
                disabled={netWorthUsd === null}
                className="flex w-full items-center justify-center gap-2 rounded-lg bg-accent px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-accent/90 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <History className="h-4 w-4" />
                Save Current Snapshot
              </button>
              {netWorthUsd === null && (
                <p className="text-center text-xs text-muted">
                  No Net Worth to snapshot yet — enter a wallet first.
                </p>
              )}

              {snapshots.length === 0 ? (
                <p className="py-6 text-center text-sm text-muted">
                  No snapshots yet — save your first snapshot to track Net
                  Worth over time.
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
                              {new Date(s.savedAt).toLocaleString('en-GB', {
                                day: 'numeric',
                                month: 'short',
                                year: 'numeric',
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </p>
                            <p className="mt-0.5 truncate text-xs text-muted">
                              {s.scopeLabel} · {s.assetCount} asset
                              {s.assetCount === 1 ? '' : 's'}
                              {s.topHoldings.length > 0 &&
                                ` · Top: ${s.topHoldings
                                  .map(
                                    (h) =>
                                      `${h.symbol} ${formatMoney(h.valueUsd)}`,
                                  )
                                  .join(' · ')}`}
                            </p>
                          </div>
                          <button
                            onClick={() => handleDeleteSnapshot(s.id)}
                            aria-label={`Delete snapshot from ${new Date(s.savedAt).toLocaleString('en-GB')}`}
                            title="Delete snapshot"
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
                              ({delta >= 0 ? '+' : ''}
                              {pct.toFixed(2)}% vs now)
                            </span>
                          )}
                          {delta === null && (
                            <span className="font-mono text-xs tabular-nums text-muted">
                              No live Net Worth to compare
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
                  Up to 30 snapshots are kept — the oldest is dropped first
                  when full.
                </p>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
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
        aria-label={`Download ${title}`}
        className={`flex shrink-0 items-center gap-2 rounded-lg px-3.5 py-2 text-sm font-semibold transition-colors ${
          downloaded
            ? 'bg-profit/15 text-profit'
            : 'border border-line bg-surface text-ink hover:border-white/15 hover:text-white'
        }`}
      >
        {downloaded ? (
          <>
            <Check className="h-4 w-4" />
            Downloaded
          </>
        ) : (
          <>
            <Download className="h-4 w-4" />
            Download
          </>
        )}
      </button>
    </div>
  );
}
