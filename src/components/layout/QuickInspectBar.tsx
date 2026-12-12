import { useState, type FormEvent } from 'react';
import { Eye, Loader2, ShieldCheck } from 'lucide-react';
import { resolveAddressInput } from '../../lib/ens';
import {
  isPresetActive,
  NOTABLE_WALLETS,
  type NotableWalletPreset,
  type PresetEntryRef,
} from '../../lib/notableWallets';
import {
  shouldClearQuickInspectStatus,
  type QuickInspectResult,
} from '../../lib/quickInspect';
import type { Address } from '../../types';
import Badge from '../ui/Badge';

interface QuickInspectBarProps {
  /**
   * Adds/selects the resolved address in the watchlist and loads its
   * portfolio. `presetLabel` names a notable-wallet preset and is
   * stored as the label only for a newly added entry — an existing
   * entry keeps the user's own label. Returns inline feedback;
   * nothing is saved on failure.
   */
  onInspect: (
    address: Address,
    ensName: string | null,
    presetLabel?: string,
  ) => QuickInspectResult;
  /** True in "All Tracked Wallets" combined view. */
  isAggregated: boolean;
  /** Addresses currently on screen (the active wallet set). */
  activeAddresses: readonly string[];
  /** Saved watchlist entries, for ENS preset active-matching. */
  watchlistEntries: readonly PresetEntryRef[];
}

/**
 * Compact inline quick-inspect form at the top of the Overview, so a
 * first-time visitor can paste any EVM address or .eth name and see
 * its live portfolio immediately — no Connect modal, no wallet, no
 * signature. Reuses the shared validation + ENS resolution flow;
 * errors and success are reported inline under the form. A row of
 * notable public wallet presets under the input runs the exact same
 * handler in one click.
 */
export default function QuickInspectBar({
  onInspect,
  isAggregated,
  activeAddresses,
  watchlistEntries,
}: QuickInspectBarProps) {
  const [input, setInput] = useState('');
  /** 'form' or a preset id while that submit is resolving. */
  const [resolvingKey, setResolvingKey] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  /** Wallet the green status refers to; cleared on scope switch. */
  const [inspectedAddress, setInspectedAddress] = useState<string | null>(
    null,
  );
  /** ENS preset addresses resolved this session, for pill highlight. */
  const [resolvedPresets, setResolvedPresets] = useState<
    Record<string, string>
  >({});

  const resolving = resolvingKey !== null;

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

  async function inspectValue(
    value: string,
    key: string,
    preset?: NotableWalletPreset,
  ): Promise<void> {
    if (resolving || value.trim() === '') return;
    setResolvingKey(key);
    setError('');
    setSuccess('');
    const resolved = await resolveAddressInput(value);
    if (!resolved.ok) {
      setResolvingKey(null);
      setError(resolved.error);
      return;
    }
    if (preset?.ensName) {
      setResolvedPresets((prev) => ({
        ...prev,
        [preset.id]: resolved.address,
      }));
    }
    const result = onInspect(
      resolved.address,
      resolved.ensName,
      preset && !preset.ensName ? preset.label : undefined,
    );
    setResolvingKey(null);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setSuccess(result.message);
    setInspectedAddress(resolved.address);
    if (!preset) setInput('');
  }

  function handleSubmit(e: FormEvent): Promise<void> {
    e.preventDefault();
    return inspectValue(input, 'form');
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
          {resolvingKey === 'form' ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              Resolving…
            </>
          ) : (
            'Inspect'
          )}
        </button>
      </form>
      <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
        <span className="text-xs font-medium text-muted">
          Notable Wallets:
        </span>
        {NOTABLE_WALLETS.map((preset) => {
          const active = isPresetActive(
            preset,
            isAggregated,
            activeAddresses,
            watchlistEntries,
            resolvedPresets,
          );
          const busy = resolvingKey === preset.id;
          return (
            <button
              key={preset.id}
              type="button"
              aria-pressed={active}
              disabled={resolving}
              onClick={() => void inspectValue(preset.input, preset.id, preset)}
              className={
                active
                  ? 'flex min-h-8 items-center gap-1.5 rounded-full border border-accent/60 bg-accent/15 px-3 text-xs font-semibold text-white transition-colors disabled:cursor-not-allowed disabled:opacity-60'
                  : 'flex min-h-8 items-center gap-1.5 rounded-full border border-line bg-surface-2 px-3 text-xs font-medium text-muted transition-colors hover:border-accent/40 hover:text-white disabled:cursor-not-allowed disabled:opacity-60'
              }
            >
              {busy && <Loader2 className="h-3 w-3 animate-spin" />}
              {preset.label}
            </button>
          );
        })}
      </div>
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
