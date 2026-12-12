import { getAddress } from 'viem';
import type { ChainId } from '../types';

/**
 * Real token logos from the TrustWallet assets repo (spot-checked
 * live 2026-12-12: ethereum/base/arbitrum/polygon/smartchain native
 * + ERC-20 logos return 200; DefiLlama's icon CDN 403s, so it is
 * not used). Contract paths need EIP-55 checksum casing — rows may
 * carry lowercase addresses, so checksum here. Any miss 404s and
 * the avatar falls back to the initial circle via onError.
 */
const TRUSTWALLET_CHAIN: Partial<Record<ChainId, string>> = {
  ethereum: 'ethereum',
  bsc: 'smartchain',
  base: 'base',
  arbitrum: 'arbitrum',
  polygon: 'polygon',
};

const ASSETS_BASE =
  'https://raw.githubusercontent.com/trustwallet/assets/master/blockchains';

/** Logo URL for a token row, or null when no clean source exists. */
export function tokenIconUrl(
  chain: ChainId,
  contract?: string | null,
): string | null {
  const slug = TRUSTWALLET_CHAIN[chain];
  if (!slug) return null;
  if (!contract) return `${ASSETS_BASE}/${slug}/info/logo.png`;
  try {
    const checksummed = getAddress(contract);
    return `${ASSETS_BASE}/${slug}/assets/${checksummed}/logo.png`;
  } catch {
    return null;
  }
}

/**
 * Blue-chip symbols whose contracts are so well-known that a yellow
 * "Not verified" badge (Sourcify simply has no entry) reads as a
 * false alarm. Honeypot/verified badges still show for these —
 * only the scary unverified state is suppressed.
 */
const BLUE_CHIP_SYMBOLS = new Set(['USDT', 'USDC', 'WETH', 'WBTC', 'DAI']);

export function isBlueChipSymbol(symbol: string): boolean {
  return BLUE_CHIP_SYMBOLS.has(symbol.trim().toUpperCase());
}
