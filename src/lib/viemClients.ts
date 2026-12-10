import { createPublicClient, fallback, http } from 'viem';
import { arbitrum, base, bsc, mainnet, polygon } from 'viem/chains';
import type { ChainId } from '../types';

/**
 * viem public clients over the public RPCs — no API key, no Node
 * polyfills in Vite. Used for real gas prices (getGasPrice) and any
 * other read-only call the app needs.
 *
 * Each chain uses viem's `fallback()` transport with the same
 * ordered public endpoints as src/lib/rpc.ts, so a 429 / timeout
 * on one endpoint automatically retries the next. The first
 * transport per chain is the one named in the spec
 * (eth.llamarpc.com / mainnet.base.org / arb1.arbitrum.io).
 *
 * Each entry keeps its own chain-specific client type (Base has
 * deposit transactions, so the clients are not interchangeable) —
 * the map is a union, not a single narrowed type.
 */
const CLIENTS = {
  ethereum: createPublicClient({
    chain: mainnet,
    transport: fallback([
      http('https://eth.llamarpc.com'),
      http('https://ethereum-rpc.publicnode.com'),
      http('https://cloudflare-eth.com'),
    ]),
  }),
  bsc: createPublicClient({
    chain: bsc,
    transport: fallback([
      http('https://bsc-dataseed.binance.org'),
      http('https://bsc-dataseed1.bnbchain.org'),
      http('https://bsc.publicnode.com'),
    ]),
  }),
  base: createPublicClient({
    chain: base,
    transport: fallback([
      http('https://mainnet.base.org'),
      http('https://base.llamarpc.com'),
      http('https://base.publicnode.com'),
    ]),
  }),
  arbitrum: createPublicClient({
    chain: arbitrum,
    transport: fallback([
      http('https://arb1.arbitrum.io/rpc'),
      http('https://arbitrum-one.publicnode.com'),
      http('https://arbitrum.llamarpc.com'),
    ]),
  }),
  polygon: createPublicClient({
    chain: polygon,
    transport: fallback([
      http('https://polygon-rpc.com'),
      http('https://polygon-bor.publicnode.com'),
      http('https://polygon.llamarpc.com'),
    ]),
  }),
  solana: null,
  bitcoin: null,
} satisfies Record<ChainId, unknown>;

/** Native gas price (wei) for an EVM chain via viem getGasPrice(). */
export async function getGasPriceWei(chain: ChainId): Promise<bigint> {
  const client = CLIENTS[chain];
  if (!client) throw new Error(`No viem client for ${chain}`);
  return client.getGasPrice();
}
