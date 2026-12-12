import { useEffect, useRef, useState } from 'react';
import { Copy, Download, ImageDown, X } from 'lucide-react';
import { shortenAddress } from '../lib/format';
import { usePrivacy } from '../lib/privacy';
import { useSettings } from '../lib/settings';
import {
  SHARE_CARD_HEIGHT,
  SHARE_CARD_WIDTH,
  copyShareCardToClipboard,
  downloadShareCard,
  drawShareCard,
  type ShareCardAllocation,
} from '../lib/shareCard';
import type { Address } from '../types';
import { useLanguage } from '../i18n/useLanguage';
import Portal from './ui/Portal';

interface ShareCardModalProps {
  open: boolean;
  onClose: () => void;
  allocation: ShareCardAllocation[];
  totalUsd: number | null;
  hasPrice: boolean;
  securityScore: number | null;
  chainCount: number;
  walletAddress: Address | null;
  onNotify: (message: string, kind?: 'success' | 'info') => void;
}

/**
 * Privacy-safe share card — "Export Flex Card" modal. Renders a crisp
 * 1200×630 PNG on a native HTML5 canvas (no screenshot libraries).
 * Exact value is hidden by default; the toggle reveals it, unless
 * Privacy Mode is on (then it stays hidden). The shown total follows
 * the active base currency from Settings (USD / EUR / IDR).
 */
export default function ShareCardModal({
  open,
  onClose,
  allocation,
  totalUsd,
  hasPrice,
  securityScore,
  chainCount,
  walletAddress,
  onNotify,
}: ShareCardModalProps) {
  const { t } = useLanguage();
  const { privateMode } = usePrivacy();
  const { formatMoney } = useSettings();
  const [showUsd, setShowUsd] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  // Privacy mode forces the value hidden.
  const effectiveShowUsd = showUsd && !privateMode;

  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent): void {
      if (e.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  useEffect(() => {
    if (!open) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    drawShareCard(canvas, {
      allocation,
      totalUsd: hasPrice ? totalUsd : null,
      // Total in the active base currency, so the card matches the
      // dashboard's currency instead of always printing USD.
      totalFormatted:
        hasPrice && totalUsd !== null ? formatMoney(totalUsd) : null,
      showUsd: effectiveShowUsd,
      securityScore,
      chainCount,
      walletLabel: walletAddress ? shortenAddress(walletAddress) : null,
      generatedAt: new Date(),
    });
  }, [
    open,
    allocation,
    totalUsd,
    hasPrice,
    securityScore,
    chainCount,
    walletAddress,
    effectiveShowUsd,
    formatMoney,
  ]);

  async function handleDownload(): Promise<void> {
    const canvas = canvasRef.current;
    if (!canvas) return;
    try {
      await downloadShareCard(canvas);
      onNotify(t('app.share.downloadedToast'), 'success');
    } catch {
      onNotify(t('app.share.downloadFailed'));
    }
  }

  async function handleCopy(): Promise<void> {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const result = await copyShareCardToClipboard(canvas);
    if (result === 'ok') {
      onNotify(t('app.share.copiedToast'), 'success');
    } else if (result === 'unsupported') {
      onNotify(t('app.share.copyUnsupported'));
    } else {
      onNotify(t('app.share.copyFailed'));
    }
  }

  if (!open) return null;
  return (
    <Portal>
    <div
      className="anim-fade fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label={t('app.exportFlexCard')}
    >
      <button
        aria-label={t('common.close')}
        onClick={onClose}
        className="absolute inset-0 bg-black/75 backdrop-blur-sm"
      />
      <div className="relative w-full max-w-3xl overflow-hidden rounded-xl border border-line bg-[#111114] shadow-2xl shadow-black/60">
        <div className="flex h-16 flex-none items-center justify-between border-b border-line px-5">
          <h2 className="flex items-center gap-2 text-base font-bold text-white">
            <ImageDown className="h-5 w-5 text-accent-2" />
            {t('app.exportFlexCard')}
          </h2>
          <button
            onClick={onClose}
            aria-label={t('common.close')}
            className="rounded-lg p-2 text-muted hover:bg-surface-2 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-4 p-5">
          <p className="text-sm text-muted">
            {t('app.share.description')}
          </p>

          <div className="overflow-hidden rounded-lg border border-line">
            <canvas
              ref={canvasRef}
              width={SHARE_CARD_WIDTH}
              height={SHARE_CARD_HEIGHT}
              className="block h-auto w-full"
              aria-label={t('app.share.previewAria')}
            />
          </div>

          <label className="flex cursor-pointer items-center gap-3 rounded-lg border border-line bg-bg px-4 py-3 text-sm">
            <input
              type="checkbox"
              checked={effectiveShowUsd}
              disabled={privateMode}
              onChange={(e) => setShowUsd(e.target.checked)}
              aria-label={t('app.share.showExactAria')}
              className="h-4 w-4 accent-accent disabled:opacity-40"
            />
            <span className="text-slate-300">
              {t('app.share.showExact')}
            </span>
            {privateMode && (
              <span className="ml-auto text-xs text-muted">
                {t('app.share.privacyOn')}
              </span>
            )}
          </label>

          <div className="flex flex-wrap gap-3">
            <button
              onClick={() => void handleDownload()}
              className="flex flex-1 items-center justify-center gap-2 rounded-lg bg-accent px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-accent/90"
            >
              <Download className="h-4 w-4" />
              {t('app.share.downloadPng')}
            </button>
            <button
              onClick={() => void handleCopy()}
              className="flex flex-1 items-center justify-center gap-2 rounded-lg border border-line bg-bg px-4 py-2.5 text-sm font-semibold text-slate-200 transition-colors hover:border-accent/50 hover:text-white"
            >
              <Copy className="h-4 w-4" />
              {t('app.share.copyImage')}
            </button>
          </div>
        </div>
      </div>
    </div>
    </Portal>
  );
}
