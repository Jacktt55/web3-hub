import type { ChainId, LiveTx } from '../types';

/**
 * "Scan Contract" cross-links — shared target logic for the compact
 * Scan buttons on Holdings, Token Portfolio and Activity rows.
 *
 * A button is only offered when the target is known to be a contract
 * on a chain the Security Scanner can actually read. EOAs, native
 * gas tokens and unknown targets get no button — never a guess.
 */

/** Chains the Contract Scan form supports (RPC + Sourcify + GoPlus). */
export const SCANNABLE_CHAINS: readonly ChainId[] = [
  'ethereum',
  'bsc',
  'base',
  'arbitrum',
  'polygon',
];

export function isScannableChain(chain: ChainId): boolean {
  return SCANNABLE_CHAINS.includes(chain);
}

/** A pending cross-link scan handed from App to the Contract Scanner. */
export interface ScanRequest {
  address: string;
  chain: ChainId;
  /** Monotonic id so repeated clicks (even same address) re-trigger. */
  nonce: number;
}

export interface ScanTarget {
  address: string;
  chain: ChainId;
}

const ADDRESS_RE = /^0x[0-9a-fA-F]{40}$/;

function target(
  address: string | null | undefined,
  chain: ChainId,
): ScanTarget | null {
  if (!address || !ADDRESS_RE.test(address)) return null;
  if (!isScannableChain(chain)) return null;
  return { address, chain };
}

/**
 * Holdings / Token Portfolio rows: only non-native ERC-20 rows carry
 * a token contract to scan. Native gas tokens (ETH/BNB/POL/…) and
 * rows without a contract address get no button.
 */
export function holdingScanTarget(row: {
  isNative: boolean;
  contract?: string;
  chain: ChainId;
}): ScanTarget | null {
  if (row.isNative) return null;
  return target(row.contract, row.chain);
}

/**
 * Activity rows: scan the contract the transaction interacted with.
 * Priority is most-specific first:
 *   1. approve/revoke — the token contract the approval targets;
 *   2. contract creation — the newly created contract;
 *   3. `to` when the explorer flags it as a contract
 *      (`is_contract`), e.g. swap routers and token contracts;
 *   4. the token contract of a token movement inside the tx.
 * A plain transfer to an EOA (is_contract false, nothing else)
 * returns null — no button, no guessing.
 */
export function activityScanTarget(
  tx: Pick<
    LiveTx,
    'chain' | 'to' | 'toIsContract' | 'createdContract' | 'approval' | 'tokenTransfers'
  >,
): ScanTarget | null {
  const approval = target(tx.approval?.contractAddress, tx.chain);
  if (approval) return approval;
  const created = target(tx.createdContract, tx.chain);
  if (created) return created;
  if (tx.toIsContract === true) {
    const interacted = target(tx.to, tx.chain);
    if (interacted) return interacted;
  }
  return target(tx.tokenTransfers[0]?.contractAddress, tx.chain);
}
