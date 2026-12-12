import { chainInfo, cheapestGas } from '../../data';
import { useLanguage } from '../../i18n/useLanguage';
import { useSettings } from '../../lib/settings';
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
  /**
   * Live badge names the REAL polling cadence (Settings →
   * Auto-Refresh Interval) instead of a hardcoded "15s" — the gas
   * loop follows that interval, so the badge must too. Manual-only
   * mode shows "Manual" because nothing polls in the background.
   */
  const { settings, formatMoney } = useSettings();
  const { t } = useLanguage();
  const liveBadge =
    settings.refreshInterval === 0
      ? t('features.gas.liveManual')
      : t('features.gas.liveRpc', { seconds: settings.refreshInterval });

  return (
    <section className="bento-card h-full rounded-2xl border border-line bg-surface p-6">
      <div className="mb-4 flex items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 text-base font-semibold text-white">
          {t('features.gas.title')}
          <Tooltip text={t('features.gas.tooltip')}>
            <span className="flex h-4 w-4 cursor-help items-center justify-center rounded-full border border-line bg-surface-2 text-[10px] font-bold text-muted hover:border-accent hover:text-white">
              ?
            </span>
          </Tooltip>
        </h2>
        {cached ? (
          <Badge variant="amber">{t('features.gas.cachedBadge')}</Badge>
        ) : live ? (
          <Badge variant="blue">{liveBadge}</Badge>
        ) : (
          <Badge variant="blue">{t('features.gas.loadingBadge')}</Badge>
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
                  <Badge variant="blue" className="max-sm:hidden">
                    {t('features.gas.cheapest')}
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
                  {mask(formatMoney(f.transferUsd))}
                </span>
                <span className="block text-muted">
                  {f.gasPriceGwei > 0
                    ? `${f.gasPriceGwei} gwei`
                    : t('features.gas.feeMarket')}
                </span>
              </span>
            </div>
          );
        })}
        {shown.length === 0 && (
          <p className="py-8 text-center text-sm text-muted">
            {fees.length === 0
              ? t('features.gas.readingLive')
              : t('features.gas.noChainMatch', { query })}
          </p>
        )}
      </div>
    </section>
  );
}
