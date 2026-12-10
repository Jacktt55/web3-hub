import { FlaskConical, Wallet } from 'lucide-react';
import { DEMO_ADDRESS, DEMO_ADDRESS_LABEL } from '../../lib/demo';
import { shortenAddress } from '../../lib/format';

interface DemoEmptyStateProps {
  /** One-click demo portfolio (sets the watch address). */
  onTryDemo: () => void;
  /** Opens the wallet modal (connect or custom address). */
  onConnect: () => void;
  /** Short heading shown above the copy. */
  title?: string;
}

/**
 * Onboarding card shown whenever no wallet is connected and no watch
 * address is active. One click loads a well-known public address
 * (vitalik.eth) so visitors can immediately explore live balances,
 * yields, NFTs and security scans — no wallet needed.
 */
export default function DemoEmptyState({
  onTryDemo,
  onConnect,
  title = 'Jelajahi tanpa wallet',
}: DemoEmptyStateProps) {
  return (
    <section className="rounded-2xl border border-line bg-surface p-6 text-center">
      <span className="mx-auto flex h-11 w-11 items-center justify-center rounded-2xl bg-accent/15">
        <FlaskConical className="h-5 w-5 text-accent-2" />
      </span>
      <h2 className="mt-3 text-lg font-bold text-white">{title}</h2>
      <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-muted">
        Lihat saldo live, yield DeFi, NFT, dan approval dari alamat publik{' '}
        <span className="font-mono text-slate-200">
          {DEMO_ADDRESS_LABEL} ({shortenAddress(DEMO_ADDRESS, 6)})
        </span>{' '}
        — tanpa menghubungkan wallet apa pun.
      </p>
      <div className="mt-5 flex flex-col items-center justify-center gap-2.5 sm:flex-row">
        <button
          onClick={onTryDemo}
          className="inline-flex items-center gap-2 rounded-xl bg-accent px-5 py-2.5 text-sm font-semibold text-white shadow-lg shadow-accent/20 transition-colors hover:bg-blue-600"
        >
          <FlaskConical className="h-4 w-4" />
          Try Demo Portfolio
        </button>
        <button
          onClick={onConnect}
          className="inline-flex items-center gap-2 rounded-xl border border-line bg-surface-2 px-5 py-2.5 text-sm font-semibold text-slate-200 transition-colors hover:text-white"
        >
          <Wallet className="h-4 w-4" />
          Connect Wallet
        </button>
      </div>
      <p className="mt-3 text-xs text-muted">
        Atau ketik alamat EVM apa pun di Connect Wallet — data dibaca
        on-chain, tidak ada yang disimpan di server.
      </p>
    </section>
  );
}
