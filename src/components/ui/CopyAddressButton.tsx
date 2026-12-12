import { useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { shortenAddress } from '../../lib/format';
import { useLanguage } from '../../i18n/useLanguage';

interface CopyAddressButtonProps {
  address: string;
  /** Show the shortened address text next to the icon. */
  showText?: boolean;
}

/** Copies an address to the clipboard; icon flips to a check on success. */
export default function CopyAddressButton({
  address,
  showText = true,
}: CopyAddressButtonProps) {
  const { t } = useLanguage();
  const [copied, setCopied] = useState(false);

  async function copy(): Promise<void> {
    try {
      await navigator.clipboard.writeText(address);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = address;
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
      onClick={(e) => {
        // Never bubble into a clickable token row — a copy tap must
        // not open the token drawer by accident.
        e.stopPropagation();
        void copy();
      }}
      title={copied ? `${t('common.copied')}!` : t('misc.ui.copyAddress')}
      aria-label={t('misc.ui.copyWalletAddress')}
      className="flex min-h-0 items-center gap-1.5 rounded-lg px-1.5 py-1 font-mono text-xs font-medium text-ink transition-colors hover:text-accent-2"
    >
      {showText && <span>{shortenAddress(address)}</span>}
      {copied ? (
        <Check className="h-3.5 w-3.5 text-accent" />
      ) : (
        <Copy className="h-3.5 w-3.5 text-muted" />
      )}
    </button>
  );
}
