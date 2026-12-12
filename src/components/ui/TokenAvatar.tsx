import { useState } from 'react';
import { tokenColor } from '../../lib/tokenColors';
import { tokenIconUrl } from '../../lib/tokenIcon';
import type { ChainId } from '../../types';

interface TokenAvatarProps {
  symbol: string;
  chain: ChainId;
  /** ERC-20 contract; omit/null for native assets. */
  contract?: string | null;
  /** Chain brand color, for the fallback initial circle. */
  chainColor: string;
  /** Diameter in px (default 32). */
  size?: number;
}

/**
 * Token avatar: real TrustWallet logo when available, existing
 * colored initial circle otherwise. The circle renders underneath
 * from the first paint and the logo fades in on load, so there is
 * never a broken-image flash; onError removes the img entirely.
 */
export default function TokenAvatar({
  symbol,
  chain,
  contract,
  chainColor,
  size = 32,
}: TokenAvatarProps) {
  const url = tokenIconUrl(chain, contract);
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const showImg = url !== null && !failed;
  return (
    <span
      className="relative flex shrink-0 items-center justify-center overflow-hidden rounded-full text-xs font-bold text-white"
      style={{
        width: size,
        height: size,
        backgroundColor: tokenColor(symbol, chainColor),
      }}
      aria-hidden="true"
    >
      {symbol.slice(0, 2)}
      {showImg && (
        <img
          src={url}
          alt=""
          loading="lazy"
          onLoad={() => setLoaded(true)}
          onError={() => setFailed(true)}
          className={`absolute inset-0 h-full w-full rounded-full object-cover transition-opacity duration-150 ${
            loaded ? 'opacity-100' : 'opacity-0'
          }`}
        />
      )}
    </span>
  );
}
