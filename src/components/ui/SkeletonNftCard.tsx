import { useLanguage } from '../../i18n/useLanguage';

/**
 * Layout-matched skeleton for one NFT grid card: square artwork area
 * plus title / collection / floor-price lines. Same dimensions as the
 * real NftCard, so the grid never shifts when images load.
 */
export default function SkeletonNftCard() {
  const { t } = useLanguage();
  return (
    <div
      className="overflow-hidden rounded-xl border border-line bg-surface"
      aria-label={t('common.loading')}
    >
      <div className="skeleton-shimmer aspect-square w-full" />
      <div className="space-y-2 p-4">
        <div className="skeleton-shimmer h-4 w-3/4 rounded-lg" />
        <div className="skeleton-shimmer h-3 w-1/2 rounded-lg" />
        <div className="skeleton-shimmer h-4 w-1/3 rounded-lg" />
      </div>
    </div>
  );
}
