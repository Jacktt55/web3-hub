import { useState } from 'react';
import { Image as ImageIcon } from 'lucide-react';
import { chainInfo } from '../../data';
import { useLanguage } from '../../i18n/useLanguage';
import { shortenAddress } from '../../lib/format';
import type { LiveNft } from '../../types';
import SkeletonNftCard from '../../components/ui/SkeletonNftCard';

interface NftGridProps {
  items: readonly LiveNft[];
  /** Opens the NFT detail drawer. */
  onSelect: (nft: LiveNft) => void;
  /**
   * "All Tracked Wallets" mode: show the owning-wallet badge. Off in
   * single-wallet mode — the owner is the active wallet by
   * definition, so a badge would be redundant.
   */
  showWalletBadges?: boolean;
}

/**
 * Layout-matched skeleton for the NFT grid — three square cards, same
 * dimensions as the real grid, so nothing shifts when NFTs load.
 */
export function NftGridSkeleton() {
  return (
    <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
      {Array.from({ length: 3 }, (_, i) => (
        <SkeletonNftCard key={i} />
      ))}
    </div>
  );
}

/**
 * Minimal 3-column square grid of REAL on-chain NFTs — artwork,
 * title, collection, and chain on the card face; contract, token
 * ID, and traits live in the detail drawer. Missing or broken
 * artwork renders a neutral placeholder tile, never fake art.
 */
export default function NftGrid({
  items,
  onSelect,
  showWalletBadges = false,
}: NftGridProps) {
  return (
    <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
      {items.map((nft) => (
        <NftCard
          key={nft.id}
          nft={nft}
          onSelect={onSelect}
          showWalletBadge={showWalletBadges}
        />
      ))}
    </div>
  );
}

function NftCard({
  nft,
  onSelect,
  showWalletBadge,
}: {
  nft: LiveNft;
  onSelect: (nft: LiveNft) => void;
  showWalletBadge: boolean;
}) {
  const [imgFailed, setImgFailed] = useState(false);
  const { t } = useLanguage();
  const chain = chainInfo(nft.chain);
  return (
    <button
      onClick={() => onSelect(nft)}
      className="group overflow-hidden rounded-xl border border-line bg-surface text-left transition-colors duration-150 hover:border-line-strong"
    >
      <div className="flex aspect-square w-full items-center justify-center overflow-hidden bg-surface-2">
        {nft.imageUrl && !imgFailed ? (
          <img
            src={nft.imageUrl}
            alt={nft.title}
            loading="lazy"
            onError={() => setImgFailed(true)}
            className="aspect-square h-full w-full object-cover transition-transform duration-150 group-hover:scale-105"
          />
        ) : (
          <span className="flex flex-col items-center gap-2 px-3 text-center">
            <ImageIcon className="h-10 w-10 text-muted" />
            <span className="text-[11px] text-muted">
              {t('features.nft.noArtwork')}
            </span>
          </span>
        )}
      </div>
      <div className="px-3 py-2.5">
        <h3 className="truncate text-sm font-semibold text-ink">
          {nft.title}
        </h3>
        <p className="mt-0.5 flex items-center gap-1.5 truncate text-[11px] font-medium text-muted">
          <i
            className="h-1.5 w-1.5 shrink-0 rounded-full"
            style={{ backgroundColor: chain.color }}
          />
          <span className="truncate">
            {nft.collection} · {chain.name}
          </span>
        </p>
        {showWalletBadge && nft.walletAddress && nft.walletLabel && (
          <p
            title={`${nft.walletLabel} — ${nft.walletAddress}`}
            className="mt-1 truncate text-[11px] font-medium text-muted"
          >
            {nft.walletLabel} · {shortenAddress(nft.walletAddress)}
          </p>
        )}
      </div>
    </button>
  );
}
