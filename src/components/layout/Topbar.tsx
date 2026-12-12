import { Eye, EyeOff, Settings } from 'lucide-react';
import { usePrivacy } from '../../lib/privacy';
import { getViewMeta } from '../../lib/router';
import type { GasFee, View } from '../../types';
import GasPill from './GasPill';
import {
  QuickInspectSearch,
  QuickInspectStatusStrip,
} from './QuickInspectBar';
import type { QuickInspectState } from '../../hooks/useQuickInspect';
import WalletSwitcher, {
  type WalletSwitcherProps,
} from './WalletSwitcher';

interface TopbarProps {
  view: View;
  /** Gas rows for the pill — live when the hook has answered. */
  gasFees?: readonly GasFee[];
  /** True when at least one gas row comes from a live RPC read. */
  gasLive?: boolean;
  /** True when gas rows come from the localStorage cache (rate-limit). */
  gasCached?: boolean;
  /** Live USD prices by symbol for the Price Alert tab. */
  prices?: Record<string, number> | null;
  /** In-app toast sink for a fired Price Alert. */
  onPriceAlert?: (message: string) => void;
  /** Shared quick-inspect state (header search + preset strip). */
  quickInspect: QuickInspectState;
  /** Multi-wallet watchlist state + actions for the switcher pill. */
  watchlist: WalletSwitcherProps;
  /** Opens the Connect Wallet modal. */
  onWalletClick: () => void;
  /** Opens the quick command palette (Ctrl+K / Cmd+K). */
  onOpenPalette: () => void;
  /** Opens the Settings slide-over drawer. */
  onOpenSettings: () => void;
}

/**
 * Clean studio header: page title left, centered Quick-Inspect
 * search (with the Ctrl+K chip inside it), then Gas/Price Alert,
 * Privacy, Settings, and the Wallet Switcher neatly right-aligned
 * and shrink-0 so the search never collapses when the live Gas
 * pill renders. The read-only trust pill lives only on the
 * Overview Notable Wallets strip. Quick-inspect feedback renders
 * as a full-width strip under the header row. Open header
 * popovers auto-close on sidebar navigation (closeSignal = view).
 *
 * Mobile (<768px): title + icon controls on row one, the search
 * bar full-width on row two — no header overflow, touch targets
 * stay ≥40px. The gas pill lives in the Live status row below on
 * small screens (same component, no logic duplicated).
 */
export default function Topbar({
  view,
  gasFees,
  gasLive = false,
  gasCached = false,
  prices = null,
  onPriceAlert,
  quickInspect,
  watchlist,
  onWalletClick,
  onOpenPalette,
  onOpenSettings,
}: TopbarProps) {
  const meta = getViewMeta(view);
  const { privateMode, togglePrivacy } = usePrivacy();

  return (
    <header className="sticky top-0 z-30 border-b border-line bg-bg/85 backdrop-blur-xl">
      <div className="mx-auto max-w-7xl px-4 sm:px-6">
        <div className="flex h-14 items-center gap-2 sm:gap-3">
          <h1 className="min-w-0 shrink truncate text-base font-semibold text-white md:w-36 md:shrink-0">
            {meta.label}
          </h1>

          {/* Centered quick-inspect search — md+ inline in the bar. */}
          <div className="mx-auto hidden min-w-[240px] max-w-md flex-1 items-center md:flex">
            <QuickInspectSearch
              state={quickInspect}
              onOpenPalette={onOpenPalette}
            />
          </div>

          <div className="ml-auto flex shrink-0 items-center gap-2 whitespace-nowrap md:ml-0">
            {/* Live gas pill — sm+ only; on mobile it lives in the
                Live status row under the header. */}
            <div className="hidden shrink-0 sm:block">
              <GasPill
                gasFees={gasFees}
                gasLive={gasLive}
                gasCached={gasCached}
                prices={prices}
                onPriceAlert={onPriceAlert}
                closeSignal={view}
              />
            </div>

            {/* Privacy mode toggle — masks all fiat/token balances. */}
            <button
              onClick={togglePrivacy}
              title={
                privateMode
                  ? 'Privacy mode on — click to show balances'
                  : 'Privacy mode — click to hide balances'
              }
              aria-label={
                privateMode ? 'Turn off privacy mode' : 'Toggle privacy mode'
              }
              aria-pressed={privateMode}
              className={`flex min-h-10 min-w-10 shrink-0 items-center justify-center whitespace-nowrap rounded-xl border p-2 transition-colors duration-150 ${
                privateMode
                  ? 'border-accent/50 bg-accent/15 text-accent'
                  : 'border-line bg-surface text-slate-300 hover:bg-surface-2 hover:text-white'
              }`}
            >
              {privateMode ? (
                <EyeOff className="h-4 w-4" />
              ) : (
                <Eye className="h-4 w-4" />
              )}
            </button>

            {/* Settings gear — next to the Privacy toggle, on mobile too. */}
            <button
              onClick={onOpenSettings}
              title="Settings"
              aria-label="Open settings"
              className="flex min-h-10 min-w-10 shrink-0 items-center justify-center whitespace-nowrap rounded-xl border border-line bg-surface p-2 text-slate-300 transition-colors duration-150 hover:bg-surface-2 hover:text-white"
            >
              <Settings className="h-4 w-4" />
            </button>

            {/* Multi-wallet switcher — connected / watchlist / aggregated. */}
            <WalletSwitcher
              {...watchlist}
              closeSignal={view}
              onOpenWalletModal={onWalletClick}
              onOpenSettings={onOpenSettings}
            />
          </div>
        </div>

        {/* Mobile search row — full width, no overflow. */}
        <div className="pb-3 md:hidden">
          <QuickInspectSearch
            state={quickInspect}
            onOpenPalette={onOpenPalette}
          />
        </div>

        {/* Quick-inspect feedback — full-width strip under the bar. */}
        <QuickInspectStatusStrip state={quickInspect} />
      </div>
    </header>
  );
}
