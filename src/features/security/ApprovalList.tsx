import { chainInfo } from '../../data';
import { formatDateTime, shortenAddress } from '../../lib/format';
import { findWatch, type ContractRiskResult } from '../../lib/live';
import { revokeGate, type RevokeRowState } from '../../lib/revoke';
import { usePrivacy } from '../../lib/privacy';
import type { Address, TokenApproval } from '../../types';
import Badge from '../../components/ui/Badge';
import {
  AddressLabelBadge,
  AddressLabelButton,
} from '../../components/ui/AddressLabel';
import CopyAddressButton from '../../components/ui/CopyAddressButton';
import SkeletonRow from '../../components/ui/SkeletonRow';
import Tooltip from '../../components/ui/Tooltip';

const RISK_BADGE = {
  low: 'green',
  medium: 'amber',
  high: 'red',
  critical: 'red',
} as const;

interface ApprovalListProps {
  /** Live allowances; null while the first on-chain read is pending. */
  approvals: readonly TokenApproval[] | null;
  /** True once a live on-chain read has completed (even if empty). */
  approvalsLive: boolean;
  /** GoPlus + Sourcify risk per token contract (lowercase address). */
  risks?: Record<string, ContractRiskResult | null> | null;
  /** True when a real wallet is connected via wagmi (revoke can send). */
  isConnected?: boolean;
  /**
   * Connected wagmi address. In aggregated mode a revoke is only
   * possible when the approval's wallet IS this address — approvals
   * belonging to other watched wallets stay read-only.
   */
  connectedAddress?: Address | null;
  /**
   * Address whose allowances are shown in single-wallet mode — the
   * approval owner when a row carries no aggregated wallet tag.
   */
  activeAddress?: Address | null;
  /** Per-row revoke tx state, keyed by approval id. */
  revokeStates?: Record<string, RevokeRowState>;
  /** One-click revoke: switch chain if needed, then approve(spender, 0). */
  onRevokeRequest: (approval: TokenApproval) => void;
}

/**
 * Wallet approval checker — allowances read live on-chain for the
 * visitor's own wallet. Each row shows inline GoPlus (honeypot) and
 * Sourcify (source verification) badges for the token contract.
 * Revoke is one-click: with the connected owner wallet it switches
 * to the allowance's chain if needed and sends approve(spender, 0),
 * with per-row Signing/Confirming/Revoked state. In read-only watch
 * mode (or a connected wallet that is not the owner) the button is
 * disabled with a "Connect wallet to revoke" tooltip.
 */
export default function ApprovalList({
  approvals,
  approvalsLive,
  risks = null,
  isConnected = false,
  connectedAddress = null,
  activeAddress = null,
  revokeStates = {},
  onRevokeRequest,
}: ApprovalListProps) {
  const { mask } = usePrivacy();

  return (
    <section className="rounded-xl border border-line bg-surface p-6">
      <div className="mb-1 flex items-center justify-between gap-3">
        <h2 className="text-lg font-bold text-white">Approval Checker</h2>
        <span className="flex items-center gap-2">
          {approvalsLive ? (
            <Badge variant="green">Live · on-chain</Badge>
          ) : (
            <Badge variant="blue">Waiting for live data</Badge>
          )}
          <Badge
            variant={
              approvals === null || approvals.length > 0 ? 'amber' : 'green'
            }
          >
            {approvals === null ? '…' : `${approvals.length} active`}
          </Badge>
        </span>
      </div>
      <p className="mb-4 text-sm text-muted">
        Token approvals to spenders, read directly from the chain (watchlist token × spender). Revoke ones you no longer use to reduce your wallet's attack surface.
      </p>

      {approvals === null ? (
        <div className="space-y-2.5">
          <SkeletonRow />
          <SkeletonRow />
          <SkeletonRow />
        </div>
      ) : approvals.length === 0 ? (
        <div className="rounded-lg border border-line bg-bg p-6 text-center">
          {approvalsLive ? (
            <>
              <p className="text-sm font-semibold text-profit">
                No active approvals — wallet is clean.
              </p>
              <p className="mt-1 text-xs text-muted">
                Read on-chain from watchlist token × spender.
              </p>
            </>
          ) : (
            <>
              <p className="text-sm font-semibold text-amber">
                On-chain read has not succeeded yet.
              </p>
              <p className="mt-1 text-xs text-muted">
                RPC not responding — try refreshing the page.
              </p>
            </>
          )}
        </div>
      ) : (
        <ul className="space-y-2.5">
          {approvals.map((a) => {
            const chain = chainInfo(a.chain);
            const watch = findWatch(a.token, a.spender);
            const risk = watch
              ? (risks?.[watch.tokenAddress.toLowerCase()] ?? null)
              : null;
            const honeypot = risk?.goplus?.isHoneypot ?? null;
            // The revoke can only come from the wallet that owns
            // the approval: the aggregated row's wallet, or the
            // active address in single-wallet mode. A connected
            // wallet that is not the owner stays read-only.
            const { canRevoke, hint: revokeHint } = revokeGate({
              isConnected,
              connectedAddress,
              ownerAddress: a.walletAddress ?? activeAddress,
              ownerLabel: a.walletLabel,
            });
            const rowState = revokeStates[a.id];
            const rowBusy =
              rowState?.status === 'signing' ||
              rowState?.status === 'confirming';
            const rowLabel =
              rowState?.status === 'signing'
                ? 'Signing...'
                : rowState?.status === 'confirming'
                  ? 'Confirming...'
                  : rowState?.status === 'revoked'
                    ? 'Revoked'
                    : 'Revoke';
            return (
              <li
                key={a.id}
                className="rounded-lg border border-line bg-bg p-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="flex flex-wrap items-center gap-2 font-semibold text-white">
                      {a.token} → {a.spender}
                      {a.walletLabel && a.walletAddress && (
                        <Badge variant="blue">
                          {a.walletLabel} · {shortenAddress(a.walletAddress)}
                        </Badge>
                      )}
                    </p>
                    <p className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-muted">
                      <span className="inline-flex items-center gap-1">
                        <i
                          className="h-2 w-2 rounded-full"
                          style={{ backgroundColor: chain.color }}
                        />
                        {chain.name}
                      </span>
                      <span>·</span>
                      <span>Allowance: {mask(a.allowance)}</span>
                      <span>·</span>
                      <span>
                        Last used{' '}
                        {a.lastUsed === ''
                          ? 'not recorded'
                          : formatDateTime(a.lastUsed)}
                      </span>
                    </p>
                    {/* Inline GoPlus / Sourcify risk badges for the token. */}
                    <div className="mt-2 flex flex-wrap items-center gap-1.5">
                      {risk === null ? (
                        <Badge variant="muted">Token risk: checking…</Badge>
                      ) : (
                        <>
                          <Badge
                            variant={
                              honeypot === true
                                ? 'red'
                                : honeypot === false
                                  ? 'green'
                                  : 'muted'
                            }
                          >
                            {honeypot === true
                              ? 'Honeypot'
                              : honeypot === false
                                ? 'Not a honeypot · GoPlus'
                                : 'Honeypot: unknown'}
                          </Badge>
                          <Badge
                            variant={risk.verified ? 'green' : 'amber'}
                          >
                            {risk.verified
                              ? 'Source verified · Sourcify'
                              : 'Source not verified'}
                          </Badge>
                          {risk.goplus?.buyTax !== null &&
                            risk.goplus?.buyTax !== undefined && (
                              <Badge variant="muted">
                                Buy tax {risk.goplus.buyTax}%
                              </Badge>
                            )}
                        </>
                      )}
                    </div>
                    <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                      <CopyAddressButton address={a.spenderAddress} />
                      <AddressLabelBadge address={a.spenderAddress} />
                      <AddressLabelButton
                        address={a.spenderAddress}
                        suggestedLabel={a.spender}
                      />
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <Badge variant={RISK_BADGE[a.risk]}>{a.risk}</Badge>
                    {canRevoke ? (
                      <button
                        onClick={() => onRevokeRequest(a)}
                        disabled={rowBusy || rowState?.status === 'revoked'}
                        title={
                          rowState?.status === 'error'
                            ? rowState.error
                            : revokeHint
                        }
                        className={
                          rowState?.status === 'revoked'
                            ? 'cursor-default rounded-lg border border-profit/40 bg-profit/10 px-3 py-1.5 text-xs font-semibold text-profit'
                            : 'rounded-lg border border-loss/40 bg-loss/10 px-3 py-1.5 text-xs font-semibold text-loss transition-colors hover:bg-loss/20 disabled:cursor-wait disabled:opacity-70'
                        }
                      >
                        {rowLabel}
                      </button>
                    ) : (
                      <Tooltip text={revokeHint}>
                        <span className="inline-flex">
                          <button
                            disabled
                            aria-label={revokeHint}
                            className="cursor-not-allowed rounded-lg border border-line bg-surface-2 px-3 py-1.5 text-xs font-semibold text-muted opacity-70"
                          >
                            Revoke
                          </button>
                        </span>
                      </Tooltip>
                    )}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
