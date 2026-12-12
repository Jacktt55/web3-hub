import { Loader2, Search, ShieldCheck } from 'lucide-react';
import { NOTABLE_WALLETS } from '../../lib/notableWallets';
import type { QuickInspectState } from '../../hooks/useQuickInspect';
import Badge from '../ui/Badge';

/** Read-only trust pill shown next to the header search / presets. */
export function ReadOnlyTrustPill({ className = '' }: { className?: string }) {
  return (
    <Badge variant="blue" className={`shrink-0 ${className}`}>
      <ShieldCheck className="h-3 w-3" />
      100% Read-Only · No Signature Required
    </Badge>
  );
}

/**
 * Sleek centered header search: paste any 0x/.eth and press Enter
 * (or Inspect) to load its live portfolio — no Connect modal, no
 * wallet, no signature. The Ctrl+K shortcut lives inside the bar
 * as a clickable kbd chip opening the command palette.
 * Error/success feedback renders as a full-width strip below the
 * header (QuickInspectStatusStrip), never squeezed inside the bar.
 */
export function QuickInspectSearch({
  state,
  onOpenPalette,
}: {
  state: QuickInspectState;
  onOpenPalette: () => void;
}) {
  const { input, resolving, resolvingKey } = state;
  return (
    <div className="relative min-w-0 flex-1">
      <form
        onSubmit={state.handleSubmit}
        role="search"
        aria-label="Quick inspect a wallet"
        className="flex items-center gap-2"
      >
        <div className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 shrink-0 -translate-y-1/2 text-muted" />
          <input
            value={input}
            onChange={(e) => state.handleInputChange(e.target.value)}
            placeholder="Inspect 0x... or .eth"
            aria-label="Wallet address or ENS name to inspect"
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            disabled={resolving}
            className="min-h-10 w-full rounded-xl border border-line bg-surface py-2 pl-9 pr-16 font-mono text-sm text-white placeholder:font-sans placeholder:text-muted transition-colors duration-150 focus:border-accent/60 focus:outline-none disabled:opacity-60 sm:pr-20"
          />
          <button
            type="button"
            onClick={onOpenPalette}
            title="Quick commands (Ctrl+K / Cmd+K)"
            aria-label="Open quick commands"
            className="absolute right-2 top-1/2 hidden shrink-0 -translate-y-1/2 items-center gap-1 whitespace-nowrap rounded-md border border-line bg-bg px-1.5 py-0.5 font-mono text-[10px] text-muted transition-colors duration-150 hover:border-accent/50 hover:text-white sm:flex"
          >
            Ctrl K
          </button>
        </div>
        <button
          type="submit"
          disabled={resolving || input.trim() === ''}
          className="flex min-h-10 shrink-0 items-center gap-2 whitespace-nowrap rounded-xl bg-accent px-3.5 text-sm font-semibold text-[#06202a] transition duration-150 hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50 sm:px-4"
        >
          {resolvingKey === 'form' ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              <span className="hidden sm:inline">Resolving…</span>
            </>
          ) : (
            'Inspect'
          )}
        </button>
      </form>
    </div>
  );
}

/**
 * Full-width subtle status strip under the header search row —
 * quick-inspect success/error feedback, visible from every view
 * without squeezing inside (or widening) the search bar itself.
 * Renders nothing when there is no feedback to show.
 */
export function QuickInspectStatusStrip({
  state,
}: {
  state: QuickInspectState;
}) {
  const { error, visibleSuccess } = state;
  if (!error && !visibleSuccess) return null;
  return (
    <div className="anim-fade pb-3">
      <div className="rounded-xl border border-line bg-surface px-3.5 py-2">
        {error && (
          <p role="alert" className="text-xs font-medium text-loss">
            {error}
          </p>
        )}
        {visibleSuccess && (
          <p role="status" className="text-xs font-medium text-accent">
            {visibleSuccess}
          </p>
        )}
      </div>
    </div>
  );
}

/**
 * Compact Notable Wallets preset strip atop the Overview — one
 * click runs the same quick-inspect handler as the header search.
 * The trust pill sits at the end of the strip on smaller screens
 * (in the header it only fits on very wide viewports).
 */
export function NotableWalletStrip({ state }: { state: QuickInspectState }) {
  const { resolving, resolvingKey } = state;
  return (
    <section
      aria-label="Notable public wallets"
      className="flex flex-wrap items-center gap-x-2 gap-y-2"
    >
      <span className="text-xs font-medium text-muted">
        Notable Wallets:
      </span>
      {NOTABLE_WALLETS.map((preset) => {
        const active = state.isActive(preset);
        const busy = resolvingKey === preset.id;
        return (
          <button
            key={preset.id}
            type="button"
            aria-pressed={active}
            disabled={resolving}
            onClick={() => state.inspectPreset(preset)}
            className={
              active
                ? 'flex min-h-8 items-center gap-1.5 rounded-full border border-accent/60 bg-accent/15 px-3 text-xs font-semibold text-white transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-60'
                : 'flex min-h-8 items-center gap-1.5 rounded-full border border-line bg-surface px-3 text-xs font-medium text-muted transition-colors duration-150 hover:border-accent/40 hover:text-white disabled:cursor-not-allowed disabled:opacity-60'
            }
          >
            {busy && <Loader2 className="h-3 w-3 animate-spin" />}
            {preset.label}
          </button>
        );
      })}
      <ReadOnlyTrustPill className="ml-auto" />
    </section>
  );
}
