import { useState } from 'react';
import { Download, ExternalLink } from 'lucide-react';
import { chainInfo } from '../../data';
import {
  historySourceLabel,
  type ActivityResult,
} from '../../lib/blockscout';
import { buildActivityValue } from '../../lib/activityValue';
import { formatDateTime, shortenAddress, timeAgo } from '../../lib/format';
import { usePrivacy } from '../../lib/privacy';
import { useSettings } from '../../lib/settings';
import type { ChainId, LiveTx, LiveTxKind } from '../../types';
import { activityScanTarget } from '../../lib/scanContract';
import ScanContractButton from '../../components/ui/ScanContractButton';
import {
  AddressLabelBadge,
  AddressLabelButton,
} from '../../components/ui/AddressLabel';
import SegmentedControl from '../../components/ui/SegmentedControl';
import SkeletonRow from '../../components/ui/SkeletonRow';

const FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'transfer', label: 'Transfer' },
  { id: 'swap', label: 'Swap' },
  { id: 'approve', label: 'Approve' },
  { id: 'revoke', label: 'Revoke' },
  { id: 'mint', label: 'Mint' },
  { id: 'stake', label: 'Stake' },
  { id: 'contract', label: 'Contract Call' },
] as const;

type FilterId = (typeof FILTERS)[number]['id'];

const KIND_LABEL: Record<LiveTxKind, string> = {
  transfer: 'Transfer',
  swap: 'Swap',
  approve: 'Approve',
  revoke: 'Revoke',
  mint: 'Mint',
  stake: 'Stake',
  contract: 'Contract Call',
};

const STATUS_DOT = {
  success: 'bg-profit',
  pending: 'bg-amber',
  failed: 'bg-loss',
} as const;

const STATUS_LABEL = {
  success: 'Succeeded',
  pending: 'Pending',
  failed: 'Failed',
} as const;

interface ActivityLogProps {
  /** Live activity state from useWalletActivity (null = not fetched yet). */
  activity: ActivityResult | null;
  loading: boolean;
  /** Show owning-wallet badges (All Tracked Wallets mode). */
  isAggregated: boolean;
  /** Live USD prices by symbol, for native-value conversion. */
  prices: Record<string, number> | null;
  /** Opens the Export Portfolio Report modal (optional entry point). */
  onExportReport?: () => void;
  /** Cross-link: jump to Contract Scan for the interacted contract. */
  onScanContract: (address: string, chain: ChainId) => void;
}

/**
 * Live on-chain transaction history for the active wallet(s), read
 * from public Blockscout instances. Every row is a real transaction
 * with an explorer link; chains that cannot be read say so honestly
 * instead of showing invented rows.
 */
export default function ActivityLog({
  activity,
  loading,
  isAggregated,
  prices,
  onExportReport,
  onScanContract,
}: ActivityLogProps) {
  const [filter, setFilter] = useState<FilterId>('all');
  const { mask } = usePrivacy();
  const { formatMoney } = useSettings();

  const txs = activity?.txs ?? [];
  const shown =
    filter === 'all' ? txs : txs.filter((t) => t.kind === filter);

  function valueLine(tx: LiveTx): string {
    return buildActivityValue(
      tx,
      chainInfo(tx.chain).nativeSymbol,
      prices,
      formatMoney,
    );
  }

  return (
    <section className="bento-card rounded-2xl border border-line bg-surface p-5 sm:p-7">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-base font-semibold text-white">Activity Log</h2>
        <div className="flex items-center gap-2">
          <span className="text-xs text-muted">
            {historySourceLabel(activity?.source)}
            {loading && activity !== null ? ' · loading more chains…' : ''}
          </span>
          {onExportReport && (
            <button
              onClick={onExportReport}
              className="flex items-center gap-1.5 rounded-lg border border-line bg-bg px-3 py-1.5 text-xs font-semibold text-ink transition-colors duration-150 hover:border-white/15 hover:text-white"
            >
              <Download className="h-3.5 w-3.5 text-accent" />
              Export Report
            </button>
          )}
        </div>
      </div>

      <div className="mb-2 overflow-x-auto">
        <SegmentedControl
          options={FILTERS}
          value={filter}
          onChange={setFilter}
          ariaLabel="Filter activity"
        />
      </div>

      {loading && activity === null ? (
        <div className="space-y-2.5 py-2">
          <SkeletonRow />
          <SkeletonRow />
          <SkeletonRow />
        </div>
      ) : shown.length === 0 ? (
        <p className="py-8 text-center text-sm text-muted">
          {txs.length === 0
            ? 'No transactions found for this address on the readable chains.'
            : 'No activity for this filter.'}
        </p>
      ) : (
        <ul className="divide-y divide-line">
          {shown.map((tx) => {
            const chain = chainInfo(tx.chain);
            const counterparty =
              tx.direction === 'in' ? tx.from : tx.to;
            const scanTarget = activityScanTarget(tx);
            return (
              <li
                key={`${tx.chain}:${tx.hash}`}
                className="group flex items-center gap-3 rounded-xl px-2 py-4 transition-colors duration-150 first:pt-2 last:pb-2 hover:bg-white/[0.03]"
              >
                <span
                  className={`h-2 w-2 shrink-0 rounded-full ${STATUS_DOT[tx.status]}`}
                  title={STATUS_LABEL[tx.status]}
                />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium text-white">
                    {KIND_LABEL[tx.kind]}
                    {tx.method && tx.kind !== 'transfer'
                      ? ` · ${tx.method}`
                      : ''}
                  </span>
                  <span className="mt-0.5 flex flex-wrap items-center gap-x-1.5 font-mono text-xs text-muted">
                    <a
                      href={`${chain.explorer}/tx/${tx.hash}`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-accent hover:underline"
                      title={`View on ${new URL(chain.explorer).hostname}`}
                    >
                      {shortenAddress(tx.hash, 6)}
                      <ExternalLink className="h-3 w-3" />
                    </a>
                    <span className="inline-flex items-center gap-1 rounded-full border border-line bg-bg px-1.5 py-0.5 font-sans text-[10px] font-medium">
                      <i
                        className="h-1.5 w-1.5 rounded-full"
                        style={{ backgroundColor: chain.color }}
                      />
                      {chain.name}
                    </span>
                    <span className="inline-flex flex-wrap items-center gap-x-1.5 gap-y-1">
                      {counterparty ? (
                        <>
                          <span>
                            {` · ${tx.direction === 'in' ? 'from' : 'to'} ${shortenAddress(counterparty)}`}
                          </span>
                          <AddressLabelBadge address={counterparty} />
                          <AddressLabelButton address={counterparty} className="opacity-0 transition-opacity duration-150 group-hover:opacity-100 focus-visible:opacity-100 max-lg:opacity-100" />
                        </>
                      ) : (
                        <span> · contract creation</span>
                      )}
                      <span>
                        {' · '}
                        <span title={formatDateTime(tx.timestampIso)}>
                          {timeAgo(tx.timestampIso)}
                        </span>
                      </span>
                    </span>
                    {isAggregated && (
                      <span className="rounded-full border border-line bg-bg px-1.5 py-0.5 font-sans text-[10px] font-medium">
                        {tx.walletLabel} · {shortenAddress(tx.walletAddress)}
                      </span>
                    )}
                  </span>
                </span>
                <span className="flex shrink-0 flex-col items-end gap-1 text-right">
                  <span className="block font-mono text-sm tabular-nums text-white">
                    {mask(valueLine(tx))}
                  </span>
                  <span className="block text-xs text-muted">
                    {STATUS_LABEL[tx.status]}
                  </span>
                  {scanTarget && (
                    <ScanContractButton
                      className="opacity-0 transition-opacity duration-150 group-hover:opacity-100 focus-visible:opacity-100 max-lg:opacity-100"
                      title={`Scan contract ${shortenAddress(scanTarget.address)} on ${chain.name}`}
                      onScan={() =>
                        onScanContract(scanTarget.address, scanTarget.chain)
                      }
                    />
                  )}
                </span>
              </li>
            );
          })}
        </ul>
      )}

      {activity &&
        (activity.errors.length > 0 ||
          activity.unavailable.length > 0 ||
          activity.enrichmentIncomplete.length > 0) && (
        <div className="mt-4 space-y-1 border-t border-line pt-3 text-xs leading-relaxed text-muted">
          {activity.enrichmentIncomplete.map((chain) => (
            <p key={`enrichment-${chain}`}>
              Token amounts for {chainInfo(chain).name} could not be
              loaded right now — affected rows say &ldquo;Token amount
              unavailable&rdquo; instead of showing a blank. Retrying
              automatically.
            </p>
          ))}
          {activity.errors.map((e) => (
            <p key={e.chain}>
              {chainInfo(e.chain).name} history could not be loaded right
              now ({e.message}) — other chains are unaffected.
            </p>
          ))}
          {activity.unavailable.map((chain) => (
            <p key={chain}>
              {chainInfo(chain).name} has no free public history API, so
              its transactions are not listed here — use the explorer
              links below for the full {chainInfo(chain).name} history.
            </p>
          ))}
        </div>
      )}
    </section>
  );
}
