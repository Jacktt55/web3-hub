import { chainInfo, cheapestGas } from '../../data';
import { formatUsd } from '../../lib/format';
import { usePrivacy } from '../../lib/privacy';
import type { GasFee } from '../../types';
import Badge from '../../components/ui/Badge';
import Tooltip from '../../components/ui/Tooltip';

interface GasTrackerProps {
  fees: readonly GasFee[];
  /** True when at least one row comes from a live RPC read. */
  live?: boolean;
  /** True when rows come from the localStorage cache (rate-limit). */
  cached?: boolean;
  /** Topbar search query — filters by chain name. */
  query?: string;
}

/** Per-chain gas comparison bars with the cheapest transfer highlighted. */
export default function GasTracker({
  fees,
  live = false,
  cached = false,
  query = '',
}: GasTrackerProps) {
  const q = query.trim().toLowerCase();
  const shown = fees.filter(
    (f) => q === '' || chainInfo(f.chain).name.toLowerCase().includes(q),
  );
  const cheapest = cheapestGas(shown.length > 0 ? shown : fees);
  const maxCost = Math.max(...fees.map((f) => f.transferUsd), 0.0001);
  const { mask } = usePrivacy();

  return (
    <section className="bento-card rounded-xl border border-line bg-surface p-6">
      <div className="mb-4 flex items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 text-base font-semibold text-white">
          Gas Tracker
          <Tooltip text="Gas fee = the cost of running a transaction on the blockchain. The busier the network, the higher the fee. Fees go to validators, not to TrashGod Vault.">
            <span className="flex h-4 w-4 cursor-help items-center justify-center rounded-full border border-line bg-surface-2 text-[10px] font-bold text-muted hover:border-accent hover:text-white">
              ?
            </span>
          </Tooltip>
        </h2>
        {cached ? (
          <Badge variant="amber">Cached RPC · Live Fallback</Badge>
        ) : live ? (
          <Badge variant="green">Live · RPC 15s</Badge>
        ) : (
          <Badge variant="blue">Seed data · Live Fallback</Badge>
        )}
      </div>
      <div>
        {shown.map((f) => {
          const chain = chainInfo(f.chain);
          const isCheapest = cheapest?.chain === f.chain;
          const width = Math.max((f.transferUsd / maxCost) * 100, 1.5);
          return (
            <div
              key={f.chain}
              className="grid grid-cols-[168px_1fr_92px] items-center gap-2.5 border-b border-line/70 py-2.5 text-sm last:border-0 max-sm:grid-cols-[88px_1fr_78px]"
            >
              <span className="flex items-center gap-2 font-medium">
                <i
                  className="h-2.5 w-2.5 shrink-0 rounded-full"
                  style={{ backgroundColor: chain.color }}
                />
                <span className="truncate">{chain.name}</span>
                {isCheapest && (
                  <Badge variant="green" className="max-sm:hidden">
                    Cheapest
                  </Badge>
                )}
              </span>
              <span className="h-2 overflow-hidden rounded-full bg-surface-2">
                <span
                  className={`block h-full rounded-full ${
                    isCheapest ? 'bg-accent' : 'bg-white/20'
                  }`}
                  style={{ width: `${width}%` }}
                />
              </span>
              <span className="text-right font-mono text-xs tabular-nums">
                <span className="block font-semibold text-white">
                  {mask(formatUsd(f.transferUsd))}
                </span>
                <span className="block text-muted">
                  {f.gasPriceGwei > 0
                    ? `${f.gasPriceGwei} gwei`
                    : 'fee market'}
                </span>
              </span>
            </div>
          );
        })}
        {shown.length === 0 && (
          <p className="py-8 text-center text-sm text-muted">
            No chain matches “{query}”.
          </p>
        )}
      </div>
    </section>
  );
}
