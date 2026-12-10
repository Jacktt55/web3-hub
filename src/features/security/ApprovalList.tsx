import { chainInfo } from '../../data';
import { formatDateTime, shortenAddress } from '../../lib/format';
import { findWatch, type ContractRiskResult } from '../../lib/live';
import { usePrivacy } from '../../lib/privacy';
import type { Address, TokenApproval } from '../../types';
import Badge from '../../components/ui/Badge';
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
  /** Opens the revoke preview for this approval (preview only). */
  onRevokeRequest: (approval: TokenApproval) => void;
}

/**
 * Wallet approval checker — allowances read live on-chain for the
 * visitor's own wallet. Each row shows inline GoPlus (honeypot) and
 * Sourcify (source verification) badges for the token contract.
 * Revoke is prepared as a preview; with a connected owner wallet it
 * sends the real approve(spender, 0) — in read-only watch mode the
 * button is disabled with a "connect owner wallet" tooltip.
 */
export default function ApprovalList({
  approvals,
  approvalsLive,
  risks = null,
  isConnected = false,
  connectedAddress = null,
  onRevokeRequest,
}: ApprovalListProps) {
  const { mask } = usePrivacy();

  return (
    <section className="rounded-2xl border border-line bg-surface p-6">
      <div className="mb-1 flex items-center justify-between gap-3">
        <h2 className="text-lg font-bold text-white">Approval Checker</h2>
        <span className="flex items-center gap-2">
          {approvalsLive ? (
            <Badge variant="green">Live · on-chain</Badge>
          ) : (
            <Badge variant="blue">Menunggu data live</Badge>
          )}
          <Badge
            variant={
              approvals === null || approvals.length > 0 ? 'amber' : 'green'
            }
          >
            {approvals === null ? '…' : `${approvals.length} aktif`}
          </Badge>
        </span>
      </div>
      <p className="mb-4 text-sm text-muted">
        Approval token ke spender, dibaca langsung dari chain (watchlist
        token × spender). Cabut yang tidak lagi dipakai untuk mengurangi
        permukaan serangan wallet.
      </p>

      {approvals === null ? (
        <div className="space-y-2.5">
          <SkeletonRow />
          <SkeletonRow />
          <SkeletonRow />
        </div>
      ) : approvals.length === 0 ? (
        <div className="rounded-xl border border-line bg-bg p-6 text-center">
          {approvalsLive ? (
            <>
              <p className="text-sm font-semibold text-profit">
                Tidak ada approval aktif — wallet bersih.
              </p>
              <p className="mt-1 text-xs text-muted">
                Dibaca on-chain dari watchlist token × spender.
              </p>
            </>
          ) : (
            <>
              <p className="text-sm font-semibold text-amber">
                Pembacaan on-chain belum berhasil.
              </p>
              <p className="mt-1 text-xs text-muted">
                RPC tidak menjawab — coba segarkan halaman.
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
            // In aggregated mode the revoke can only come from the
            // wallet that actually owns the approval.
            const ownsApproval =
              !a.walletAddress ||
              connectedAddress === null ||
              a.walletAddress.toLowerCase() ===
                connectedAddress.toLowerCase();
            const canRevoke = isConnected && ownsApproval;
            const revokeHint = !isConnected
              ? 'Connect owner wallet to revoke — mode baca-saja tidak bisa mengirim transaksi.'
              : !ownsApproval
                ? `Approval ini milik ${a.walletLabel ?? 'wallet lain'} — hubungkan wallet itu untuk revoke.`
                : 'Kirim approve(spender, 0) dari wallet yang terhubung';
            return (
              <li
                key={a.id}
                className="rounded-xl border border-line bg-bg p-4"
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
                        Terakhir dipakai{' '}
                        {a.lastUsed === ''
                          ? 'tidak tercatat'
                          : formatDateTime(a.lastUsed)}
                      </span>
                    </p>
                    {/* Inline GoPlus / Sourcify risk badges for the token. */}
                    <div className="mt-2 flex flex-wrap items-center gap-1.5">
                      {risk === null ? (
                        <Badge variant="muted">Risiko token: memeriksa…</Badge>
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
                                ? 'Bukan honeypot · GoPlus'
                                : 'Honeypot: tidak diketahui'}
                          </Badge>
                          <Badge
                            variant={risk.verified ? 'green' : 'amber'}
                          >
                            {risk.verified
                              ? 'Source terverifikasi · Sourcify'
                              : 'Source tidak terverifikasi'}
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
                    <div className="mt-1.5">
                      <CopyAddressButton address={a.spenderAddress} />
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <Badge variant={RISK_BADGE[a.risk]}>{a.risk}</Badge>
                    {canRevoke ? (
                      <button
                        onClick={() => onRevokeRequest(a)}
                        title={revokeHint}
                        className="rounded-lg border border-loss/40 bg-loss/10 px-3 py-1.5 text-xs font-semibold text-loss transition-colors hover:bg-loss/20"
                      >
                        Cabut
                      </button>
                    ) : (
                      <Tooltip text={revokeHint}>
                        <span className="inline-flex">
                          <button
                            disabled
                            aria-label={revokeHint}
                            className="cursor-not-allowed rounded-lg border border-line bg-surface-2 px-3 py-1.5 text-xs font-semibold text-muted opacity-70"
                          >
                            Cabut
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
