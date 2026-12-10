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
  title = 'Explore without a wallet',
}: DemoEmptyStateProps) {
  return (
    <section className="rounded-xl border border-line bg-surface p-6 text-center">
      <span className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl bg-accent/15">
        <FlaskConical className="h-5 w-5 text-accent-2" />
      </span>
      <h2 className="mt-3 text-lg font-bold text-white">{title}</h2>
      <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-muted">
        View live balances, DeFi yield, NFTs, and approvals from the public address{' '}
        <span className="font-mono text-slate-200">
          {DEMO_ADDRESS_LABEL} ({shortenAddress(DEMO_ADDRESS, 6)})
        </span>{' '}
        — without connecting any wallet.
      </p>
      <div className="mt-5 flex flex-col items-center justify-center gap-2.5 sm:flex-row">
        <button
          onClick={onTryDemo}
          className="inline-flex items-center gap-2 rounded-lg bg-accent px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:brightness-110"
        >
          <FlaskConical className="h-4 w-4" />
          Try Demo Portfolio
        </button>
        <button
          onClick={onConnect}
          className="inline-flex items-center gap-2 rounded-lg border border-line bg-surface-2 px-5 py-2.5 text-sm font-semibold text-slate-200 transition-colors hover:text-white"
        >
          <Wallet className="h-4 w-4" />
          Connect Wallet
        </button>
      </div>
      <p className="mt-3 text-xs text-muted">
        Or type any EVM address in Connect Wallet — data is read on-chain, nothing is stored on a server.
      </p>
    </section>
  );
}
