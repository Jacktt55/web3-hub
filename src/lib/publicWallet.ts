import type { Address } from '../types';

/**
 * Well-known public address — vitalik.eth. Used ONLY by the
 * "Inspect Public Wallet (vitalik.eth)" empty state so first-time
 * visitors can explore 100% live on-chain balances, yields, NFTs,
 * activity, and security scans without connecting their own wallet.
 * This is a real public address read live, not demo data, and no
 * personal data is involved.
 */
export const PUBLIC_WALLET_ADDRESS =
  '0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045' as Address;

export const PUBLIC_WALLET_LABEL = 'vitalik.eth';
