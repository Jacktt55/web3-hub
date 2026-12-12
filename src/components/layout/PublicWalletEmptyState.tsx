import { Eye, Wallet } from 'lucide-react';
import {
  PUBLIC_WALLET_ADDRESS,
  PUBLIC_WALLET_LABEL,
} from '../../lib/publicWallet';
import { useLanguage } from '../../i18n/useLanguage';
import { shortenAddress } from '../../lib/format';
import Badge from '../ui/Badge';

interface PublicWalletEmptyStateProps {
  /** One-click public-wallet inspection (sets the watch address). */
  onInspectPublic: () => void;
  /** Opens the wallet modal (connect or custom address). */
  onConnect: () => void;
  /** Short heading shown above the copy. */
  title?: string;
}

/**
 * Onboarding card shown whenever no wallet is connected and no watch
 * address is active. One click loads a well-known public address
 * (vitalik.eth) so visitors can immediately explore live balances,
 * yields, NFTs, activity, and security scans — 100% real on-chain
 * data, read-only, no wallet needed.
 */
export default function PublicWalletEmptyState({
  onInspectPublic,
  onConnect,
  title,
}: PublicWalletEmptyStateProps) {
  const { t } = useLanguage();
  return (
    <section className="rounded-xl border border-line bg-surface p-6 text-center">
      <span className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl bg-accent/15">
        <Eye className="h-5 w-5 text-accent-2" />
      </span>
      <h2 className="mt-3 text-lg font-bold text-white">
        {title ?? t('layout.emptyState.title')}
      </h2>
      <div className="mt-2 flex justify-center">
        <Badge variant="blue">{t('layout.emptyState.liveReadOnly')}</Badge>
      </div>
      <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-muted">
        {t('layout.emptyState.descriptionBefore')}
        <span className="font-mono text-slate-200">
          {PUBLIC_WALLET_LABEL} ({shortenAddress(PUBLIC_WALLET_ADDRESS)})
        </span>
        {t('layout.emptyState.descriptionAfter')}
      </p>
      <div className="mt-5 flex flex-col items-center justify-center gap-2.5 sm:flex-row">
        <button
          onClick={onInspectPublic}
          className="inline-flex items-center gap-2 rounded-lg bg-accent px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:brightness-110"
        >
          <Eye className="h-4 w-4" />
          {t('layout.emptyState.inspectPublic', {
            label: PUBLIC_WALLET_LABEL,
          })}
        </button>
        <button
          onClick={onConnect}
          className="inline-flex items-center gap-2 rounded-lg border border-line bg-surface-2 px-5 py-2.5 text-sm font-semibold text-slate-200 transition-colors hover:text-white"
        >
          <Wallet className="h-4 w-4" />
          {t('layout.connectWallet')}
        </button>
      </div>
      <p className="mt-3 text-xs text-muted">
        {t('layout.emptyState.footnote')}
      </p>
    </section>
  );
}
