import { useState } from 'react';
import { AlertTriangle, Check, Copy, Info, Send, X } from 'lucide-react';
import { chainInfo } from '../../data';
import { useLanguage } from '../../i18n/useLanguage';
import type { PreparedTx } from '../../types';
import CopyAddressButton from '../ui/CopyAddressButton';
import Portal from '../ui/Portal';

export interface TxSendState {
  status: 'idle' | 'pending' | 'confirming' | 'success' | 'error';
  hash?: string;
  error?: string;
}

interface TxPreviewModalProps {
  tx: PreparedTx | null;
  onClose: () => void;
  onCopied: () => void;
  /** True when a real wallet is connected — the revoke can be sent. */
  canSend?: boolean;
  /** Live send status, driven by wagmi in the parent. */
  sendState?: TxSendState;
  /** Sends the real approve(spender, 0) via the connected wallet. */
  onSend?: () => void;
}

/**
 * Transaction preview modal. Always shows the full preview first.
 * When a real wallet is connected, the visitor can send the real
 * transaction from this modal (their wallet still asks for the final
 * signature). Without a connected wallet it stays preview-only.
 */
export default function TxPreviewModal({
  tx,
  onClose,
  onCopied,
  canSend = false,
  sendState = { status: 'idle' },
  onSend,
}: TxPreviewModalProps) {
  const { t } = useLanguage();
  const [copied, setCopied] = useState(false);
  if (!tx) return null;
  const chain = chainInfo(tx.chain);

  async function copySummary(): Promise<void> {
    if (!tx) return;
    try {
      await navigator.clipboard.writeText(tx.summary);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = tx.summary;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
    }
    setCopied(true);
    onCopied();
    window.setTimeout(() => setCopied(false), 2000);
  }

  return (
    <Portal>
    <div
      className="anim-fade fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label={t('layout.txPreview.previewAria', { title: tx.title })}
    >
      <button
        aria-label={t('layout.txPreview.closePreview')}
        onClick={onClose}
        className="absolute inset-0 bg-black/75 backdrop-blur-sm"
      />
      <div className="relative max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-xl border border-line bg-[#111114] shadow-2xl shadow-black/60">
        <div className="flex items-center justify-between border-b border-line px-5 py-4">
          <h2 className="text-base font-bold text-white">{tx.title}</h2>
          <button
            onClick={onClose}
            aria-label={t('common.close')}
            className="rounded-lg p-2 text-muted hover:bg-surface-2 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-4 p-5">
          <div className="flex items-start gap-3 rounded-lg border border-accent/30 bg-accent/10 p-3.5 text-sm text-slate-300">
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-accent-2" />
            <p>
              {canSend ? (
                <>{t('layout.txPreview.canSendInfo')}</>
              ) : (
                <>
                  {t('layout.txPreview.previewOnlyBefore')}
                  <b className="text-white">
                    {t('layout.txPreview.previewOnlyBold')}
                  </b>
                  {t('layout.txPreview.previewOnlyAfter')}
                </>
              )}
            </p>
          </div>

          {tx.note && (
            <div className="flex items-start gap-3 rounded-lg border border-amber/30 bg-amber/10 p-3.5 text-sm text-amber">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <p>{tx.note}</p>
            </div>
          )}

          <dl className="space-y-2.5 text-sm">
            <div className="flex items-center justify-between gap-3">
              <dt className="text-muted">{t('layout.txPreview.chain')}</dt>
              <dd className="flex items-center gap-1.5 font-medium text-white">
                <i
                  className="h-2 w-2 rounded-full"
                  style={{ backgroundColor: chain.color }}
                />
                {chain.name}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-3">
              <dt className="text-muted">{t('layout.txPreview.from')}</dt>
              <dd>
                <CopyAddressButton address={tx.from} />
              </dd>
            </div>
            <div className="flex items-center justify-between gap-3">
              <dt className="text-muted">
                {t('layout.txPreview.toContract')}
              </dt>
              <dd>
                <CopyAddressButton address={tx.to} />
              </dd>
            </div>
            <div className="flex items-center justify-between gap-3">
              <dt className="text-muted">
                {t('layout.txPreview.function')}
              </dt>
              <dd className="font-mono text-white">{tx.functionName}</dd>
            </div>
            <div className="flex items-center justify-between gap-3">
              <dt className="text-muted">{t('layout.txPreview.value')}</dt>
              <dd className="font-mono font-semibold text-white">
                {tx.value}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-3">
              <dt className="text-muted">
                {t('layout.txPreview.estimatedGas')}
              </dt>
              <dd className="font-mono text-white">
                {tx.gasEstimate !== null
                  ? tx.gasEstimate.toString()
                  : t('layout.txPreview.notEstimated')}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-3">
              <dt className="text-muted">{t('layout.txPreview.fee')}</dt>
              <dd className="font-mono text-white">
                {tx.feeNative} {tx.feeUsd !== '—' && `(${tx.feeUsd})`}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-3">
              <dt className="text-muted">
                {t('layout.txPreview.calldata')}
              </dt>
              <dd className="max-w-[260px] truncate">
                <CopyAddressButton address={tx.calldata} />
              </dd>
            </div>
          </dl>

          <div className="flex flex-col gap-2.5 sm:flex-row">
            {canSend && sendState.status !== 'success' && (
              <button
                onClick={onSend}
                disabled={
                  sendState.status === 'pending' ||
                  sendState.status === 'confirming'
                }
                className="flex flex-1 items-center justify-center gap-2 rounded-lg bg-accent px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:brightness-110 disabled:cursor-wait disabled:opacity-60"
              >
                <Send className="h-4 w-4" />
                {sendState.status === 'pending'
                  ? t('layout.txPreview.waitingSignature')
                  : sendState.status === 'confirming'
                    ? t('layout.txPreview.waitingConfirmation')
                    : t('layout.txPreview.sendRevoke')}
              </button>
            )}
            <button
              onClick={() => void copySummary()}
              className="flex flex-1 items-center justify-center gap-2 rounded-lg bg-accent px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:brightness-110"
            >
              {copied ? (
                <Check className="h-4 w-4 text-profit" />
              ) : (
                <Copy className="h-4 w-4" />
              )}
              {copied
                ? t('layout.copiedExclaim')
                : t('layout.txPreview.copySummary')}
            </button>
            <button
              onClick={onClose}
              className="rounded-lg border border-line bg-surface-2 px-4 py-2.5 text-sm font-semibold text-slate-300 transition-colors hover:text-white"
            >
              {t('common.close')}
            </button>
          </div>
          {sendState.status === 'success' && sendState.hash && (
            <p className="rounded-lg border border-profit/30 bg-profit/10 p-3 text-center text-sm text-profit">
              {t('layout.txPreview.revokeSent')}
              <a
                href={`${chain.explorer}/tx/${sendState.hash}`}
                target="_blank"
                rel="noreferrer"
                className="font-mono font-semibold underline"
              >
                {sendState.hash.slice(0, 10)}…{sendState.hash.slice(-8)}
              </a>
            </p>
          )}
          {sendState.status === 'error' && (
            <p className="rounded-lg border border-loss/30 bg-loss/10 p-3 text-center text-sm text-loss">
              {sendState.error ?? t('layout.txPreview.txFailed')}
            </p>
          )}
          <p className="text-center text-xs text-muted">
            {t('layout.txPreview.footerNote')}
          </p>
        </div>
      </div>
    </div>
    </Portal>
  );
}
