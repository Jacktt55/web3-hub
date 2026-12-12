import { useState } from 'react';
import { Check, Copy, Wallet } from 'lucide-react';
import { useLanguage } from '../../i18n/useLanguage';
import { shortenAddress } from '../../lib/format';
import { usePrivacy } from '../../lib/privacy';
import type { Address } from '../../types';

interface WalletAddressPillProps {
  /** The actually-active wallet (connected / selected watchlist entry / manual). Null = no wallet yet, renders nothing. */
  address: Address | null;
}

/**
 * Sleek monospace pill for the active wallet address, shown next to
 * the Live status bar. One click copies the full address; the icon
 * flips to a check + "Copied" for 2s. Privacy Mode masks the
 * displayed address (••••••) — the copy itself is an explicit user
 * action, so it still copies the real address.
 */
export default function WalletAddressPill({
  address,
}: WalletAddressPillProps) {
  const { t } = useLanguage();
  const { mask } = usePrivacy();
  const [copied, setCopied] = useState(false);

  // Early return AFTER all hooks. Bind a local const so the copy
  // closure sees a non-null address (TS does not preserve narrowing
  // of a destructured prop inside a closure).
  if (!address) return null;
  const addr: Address = address;

  async function copy(): Promise<void> {
    try {
      await navigator.clipboard.writeText(addr);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = addr;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  }

  return (
    <button
      onClick={() => void copy()}
      title={
        copied
          ? t('layout.copiedExclaim')
          : t('layout.walletPill.copyActiveAddress')
      }
      aria-label={t('layout.walletPill.copyActiveAddress')}
      className="flex min-h-10 items-center gap-1.5 rounded-lg border border-line bg-surface px-3 font-mono text-xs text-slate-200 transition-colors duration-150 hover:border-white/15 hover:text-white"
    >
      <Wallet className="h-3.5 w-3.5 shrink-0 text-accent" />
      <span className="tabular-nums">{mask(shortenAddress(address))}</span>
      {copied ? (
        <>
          <Check className="h-3.5 w-3.5 shrink-0 text-accent" />
          <span className="font-sans font-semibold text-accent">
            {t('common.copied')}
          </span>
        </>
      ) : (
        <Copy className="h-3.5 w-3.5 shrink-0 text-muted" />
      )}
    </button>
  );
}
