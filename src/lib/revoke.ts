import { erc20Abi, getAddress } from 'viem';
import { shortenAddress } from './format';
import type { ApprovalWatch } from './live';
import { CHAIN_ID_NUMBERS } from './rpc';
import type { Address, TokenApproval } from '../types';
import { translateStored } from '../i18n/translations';

/**
 * One-click ERC-20 allowance revoke — pure helpers for the Security
 * Scanner → Allowances flow. Kept side-effect free so the gating
 * predicate, write arguments, and error classification can be
 * verified headlessly; the actual wagmi send lives in App.
 */

/** Per-row revoke transaction state, keyed by approval id in App. */
export type RevokeRowState =
  | { status: 'signing' }
  | { status: 'confirming'; hash: string }
  | { status: 'revoked'; hash: string }
  | { status: 'error'; error: string };

export interface RevokeGate {
  canRevoke: boolean;
  /** Tooltip / aria text explaining the button state. */
  hint: string;
}

/**
 * Who may revoke an approval: only the connected wallet that owns it.
 * Read-only/manual watchlist mode (nothing connected) and a connected
 * wallet that is not the approval's owner both stay disabled.
 */
export function revokeGate(args: {
  isConnected: boolean;
  connectedAddress: Address | null;
  /** Wallet that owns the approval (aggregated row owner or active). */
  ownerAddress: Address | null;
  ownerLabel?: string;
}): RevokeGate {
  const { isConnected, connectedAddress, ownerAddress, ownerLabel } = args;
  if (!isConnected || !connectedAddress) {
    return {
      canRevoke: false,
      hint: 'Connect wallet to revoke — read-only mode cannot send transactions.',
    };
  }
  if (
    ownerAddress &&
    connectedAddress.toLowerCase() !== ownerAddress.toLowerCase()
  ) {
    return {
      canRevoke: false,
      hint: `Connect wallet to revoke — this approval belongs to ${
        ownerLabel ?? shortenAddress(ownerAddress)
      } (${shortenAddress(ownerAddress)}), not the connected wallet ${shortenAddress(connectedAddress)}.`,
    };
  }
  return {
    canRevoke: true,
    hint: 'Send approve(spender, 0) from the connected wallet',
  };
}

/**
 * wagmi writeContract arguments for the revoke: approve(spender, 0)
 * on the token contract, on the allowance's chain. The spender and
 * token contract come from the curated watchlist pair, never from
 * display strings.
 */
export function buildRevokeWriteArgs(
  approval: TokenApproval,
  watch: ApprovalWatch,
) {
  return {
    // getAddress normalizes EIP-55 casing — viem rejects a
    // wrongly-cased address at encode time.
    address: getAddress(watch.tokenAddress),
    abi: erc20Abi,
    functionName: 'approve' as const,
    args: [getAddress(watch.spenderAddress), 0n] as const,
    chainId: CHAIN_ID_NUMBERS[approval.chain],
  };
}

/** True when the wallet must switch networks before the write. */
export function revokeNeedsChainSwitch(
  approval: TokenApproval,
  walletChainId: number | undefined,
): boolean {
  return walletChainId !== CHAIN_ID_NUMBERS[approval.chain];
}

/** Human message for a failed switch/sign/send — never throws. */
export function revokeErrorMessage(error: unknown): string {
  const message =
    error instanceof Error ? error.message : String(error ?? '');
  if (
    /user rejected|user denied|rejected the request|denied transaction/i.test(
      message,
    )
  ) {
    return translateStored('lib.revoke.cancelled');
  }
  if (/switch|chain/i.test(message)) {
    return translateStored('lib.revoke.switchFailed');
  }
  return translateStored('lib.revoke.sendFailed');
}
