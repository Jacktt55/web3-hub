import { useState } from 'react';
import { DEMO_ACTIVITY, type ActivityKind } from '../../data/activity';
import { usePrivacy } from '../../lib/privacy';
import SegmentedControl from '../../components/ui/SegmentedControl';

const FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'swap', label: 'Swap' },
  { id: 'mint', label: 'Mint' },
  { id: 'stake', label: 'Stake' },
  { id: 'revoke', label: 'Revoke' },
] as const;

type FilterId = (typeof FILTERS)[number]['id'];

const STATUS_DOT = {
  success: 'bg-profit',
  pending: 'bg-amber',
  failed: 'bg-loss',
} as const;

const STATUS_LABEL = {
  success: 'Berhasil',
  pending: 'Tertunda',
  failed: 'Gagal',
} as const;

function truncateHash(hash: string): string {
  return `${hash.slice(0, 8)}…${hash.slice(-6)}`;
}

/**
 * Filterable transaction history (demo rows, clearly labelled) —
 * quiet hairline-divided timeline list, one row per event.
 */
export default function ActivityLog() {
  const [filter, setFilter] = useState<FilterId>('all');
  const { mask } = usePrivacy();
  const shown =
    filter === 'all'
      ? DEMO_ACTIVITY
      : DEMO_ACTIVITY.filter(
          (a) => a.kind === (filter as ActivityKind),
        );

  return (
    <section className="rounded-xl border border-line bg-surface p-6">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-base font-semibold text-white">Activity Log</h2>
        <span className="text-xs text-muted">Data contoh (demo)</span>
      </div>

      <div className="mb-2">
        <SegmentedControl
          options={FILTERS}
          value={filter}
          onChange={setFilter}
          ariaLabel="Filter aktivitas"
        />
      </div>

      {shown.length === 0 ? (
        <p className="py-8 text-center text-sm text-muted">
          Tidak ada aktivitas untuk filter ini.
        </p>
      ) : (
        <ul className="divide-y divide-line">
          {shown.map((a) => (
            <li
              key={a.hash}
              className="flex items-center gap-3 py-3.5 first:pt-1 last:pb-1"
            >
              <span
                className={`h-2 w-2 shrink-0 rounded-full ${STATUS_DOT[a.status]}`}
                title={STATUS_LABEL[a.status]}
              />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium text-white">
                  {a.summary}
                </span>
                <span className="mt-0.5 block font-mono text-xs text-muted">
                  {truncateHash(a.hash)} ·{' '}
                  <span className="capitalize">{a.kind}</span> · {a.time}
                </span>
              </span>
              <span className="shrink-0 text-right">
                <span className="block font-mono text-sm tabular-nums text-white">
                  {mask(a.value)}
                </span>
                <span className="block text-xs text-muted">
                  {STATUS_LABEL[a.status]}
                </span>
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
