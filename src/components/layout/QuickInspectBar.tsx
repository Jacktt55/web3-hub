import { useState, type FormEvent } from 'react';
import { Eye, Loader2, ShieldCheck } from 'lucide-react';
import { resolveAddressInput } from '../../lib/ens';
import {
  shouldClearQuickInspectStatus,
  type QuickInspectResult,
} from '../../lib/quickInspect';
import type { Address } from '../../types';
import Badge from '../ui/Badge';

interface QuickInspectBarProps {
  /**
   * Adds/selects the resolved address in the watchlist and loads its
   * portfolio. Returns inline feedback; nothing is saved on failure.
   */
  onInspect: (
    address: Address,
    ensName: string | null,
  ) => QuickInspectResult;
  /** True in "All Tracked Wallets" combined view. */
  isAggregated: boolean;
  /** Addresses currently on screen (the active wallet set). */
  activeAddresses: readonly string[];
}

/**
 * Compact inline quick-inspect form at the top of the Overview, so a
 * first-time visitor can paste any EVM address or .eth name and see
 * its live portfolio immediately — no Connect modal, no wallet, no
 * signature. Reuses the shared validation + ENS resolution flow;
 * errors and success are reported inline under the form.
 */
export default function QuickInspectBar({
  onInspect,
  isAggregated,
  activeAddresses,
}: QuickInspectBarProps) {
  const [input, setInput] = useState('');
  const [resolving, setResolving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  /** Wallet the green status refers to; cleared on scope switch. */
  const [inspectedAddress, setInspectedAddress] = useState<string | null>(
    null,
  );

  // Switching to "All Tracked Wallets" or another wallet must not
  // leave a stale single-wallet status on screen. Derived at
  // render: the selection change caused by the submit itself
  // keeps it (the inspected address is then the active one).
  const visibleSuccess = shouldClearQuickInspectStatus(
    inspectedAddress,
    isAggregated,
    activeAddresses,
  )
    ? ''
    : success;

  async function handleSubmit(e: FormEvent): Promise<void> {
    e.preventDefault();
    if (resolving || input.trim() === '') return;
    setResolving(true);
    setError('');
    setSuccess('');
    const resolved = await resolveAddressInput(input);
    if (!resolved.ok) {
      setResolving(false);
      setError(resolved.error);
      return;
    }
    const result = onInspect(resolved.address, resolved.ensName);
    setResolving(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setSuccess(result.message);
    setInspectedAddress(resolved.address);
    setInput('');
  }

  return (
    <section
      aria-label="Quick inspect a wallet"
      className="rounded-xl border border-line bg-surface p-3 sm:p-4"
    >
      <div className="mb-2.5 flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <span className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted">
          <Eye className="h-3.5 w-3.5 text-accent-2" />
          Quick inspect
        </span>
        <Badge variant="green">
          <ShieldCheck className="h-3 w-3" />
          100% Read-Only · No Signature Required
        </Badge>
      </div>
      <form onSubmit={handleSubmit} className="flex gap-2">
        <input
          value={input}
          onChange={(e) => {
            setInput(e.target.value);
            if (error) setError('');
            if (success) setSuccess('');
          }}
          placeholder="Inspect 0x... or .eth"
          aria-label="Wallet address or ENS name to inspect"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          disabled={resolving}
          className="min-h-11 min-w-0 flex-1 rounded-lg border border-line bg-surface-2 px-3.5 font-mono text-sm text-white placeholder:font-sans placeholder:text-muted focus:border-accent/60 focus:outline-none disabled:opacity-60"
        />
        <button
          type="submit"
          disabled={resolving || input.trim() === ''}
          className="flex min-h-11 shrink-0 items-center gap-2 rounded-lg bg-accent px-4 text-sm font-semibold text-white transition-colors hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50 sm:px-5"
        >
          {resolving ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              Resolving…
            </>
          ) : (
            'Inspect'
          )}
        </button>
      </form>
      {error && (
        <p role="alert" className="mt-2 text-xs font-medium text-loss">
          {error}
        </p>
      )}
      {visibleSuccess && (
        <p role="status" className="mt-2 text-xs font-medium text-profit">
          {visibleSuccess}
        </p>
      )}
    </section>
  );
}
