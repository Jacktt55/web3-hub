import { useState } from 'react';
import { generativeArt } from '../../lib/generativeArt';
import { shortenAddress } from '../../lib/format';
import type { DemoNft } from '../../types';
import SkeletonNftCard from '../../components/ui/SkeletonNftCard';

interface NftGridProps {
  items: readonly DemoNft[];
  /** Opens the NFT detail drawer. */
  onSelect: (nft: DemoNft) => void;
  /**
   * "All Tracked Wallets" mode: show the owning-wallet badge on real
   * (Alchemy) NFTs. Off in single-wallet mode — the owner is the
   * active wallet by definition, so a badge would be redundant.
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
 * Minimal 3-column square grid — artwork + title only. Collection,
 * floor, traits, and rarity live in the detail drawer, not on the
 * card face.
 * Demo items use deterministic generative SVG (data URI, never a
 * hotlink); real Alchemy NFTs use their own image URL, falling back
 * to generative art when the URL is missing or fails to load.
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
  nft: DemoNft;
  onSelect: (nft: DemoNft) => void;
  showWalletBadge: boolean;
}) {
  const [imgFailed, setImgFailed] = useState(false);
  const src =
    nft.artwork && !imgFailed ? nft.artwork : generativeArt(nft.id);
  return (
    <button
      onClick={() => onSelect(nft)}
      className="group overflow-hidden rounded-xl border border-line bg-surface text-left transition-colors duration-150 hover:border-white/15"
    >
      <div className="aspect-square w-full overflow-hidden bg-surface-2">
        <img
          src={src}
          alt={nft.title}
          loading="lazy"
          onError={() => setImgFailed(true)}
          className="aspect-square h-full w-full object-cover transition-transform duration-150 group-hover:scale-105"
        />
      </div>
      <div className="px-3 py-2.5">
        <h3 className="truncate text-sm font-semibold text-white">
          {nft.title}
        </h3>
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
