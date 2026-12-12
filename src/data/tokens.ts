import type { ChainInfo, GasFee } from '../types';

/**
 * Public reference data — chain metadata only.
 * No personal data and no seeded figures live here: prices and gas
 * are read live at runtime (CoinGecko + public RPCs), and until the
 * first live read lands the UI shows honest loading states.
 */

export const CHAINS: readonly ChainInfo[] = [
  {
    id: 'ethereum',
    name: 'Ethereum',
    nativeSymbol: 'ETH',
    color: '#627eea',
    explorer: 'https://etherscan.io',
  },
  {
    id: 'bsc',
    name: 'BNB Chain',
    nativeSymbol: 'BNB',
    color: '#f0b90b',
    explorer: 'https://bscscan.com',
  },
  {
    id: 'base',
    name: 'Base',
    nativeSymbol: 'ETH',
    color: '#0052ff',
    explorer: 'https://basescan.org',
  },
  {
    id: 'solana',
    name: 'Solana',
    nativeSymbol: 'SOL',
    color: '#14f195',
    explorer: 'https://solscan.io',
  },
  {
    id: 'arbitrum',
    name: 'Arbitrum',
    nativeSymbol: 'ETH',
    color: '#28a0f0',
    explorer: 'https://arbiscan.io',
  },
  {
    id: 'polygon',
    name: 'Polygon',
    nativeSymbol: 'POL',
    color: '#8247e5',
    explorer: 'https://polygonscan.com',
  },
  {
    id: 'bitcoin',
    name: 'Bitcoin',
    nativeSymbol: 'BTC',
    color: '#f7931a',
    explorer: 'https://mempool.space',
  },
] as const;

export function chainInfo(chain: ChainInfo['id']): ChainInfo {
  const found = CHAINS.find((c) => c.id === chain);
  if (!found) throw new Error(`Unknown chain: ${chain}`);
  return found;
}

/** Cheapest chain for a plain transfer, by USD cost. */
export function cheapestGas(
  fees: readonly GasFee[],
): GasFee | undefined {
  return [...fees]
    .filter((f) => f.transferUsd > 0)
    .sort((a, b) => a.transferUsd - b.transferUsd)[0];
}
