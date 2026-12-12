import { Command, Eye, EyeOff, Settings } from 'lucide-react';
import { usePrivacy } from '../../lib/privacy';
import { getViewMeta } from '../../lib/router';
import type { GasFee, View } from '../../types';
import GasPill from './GasPill';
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
 * Minimal top utility bar (h-14, blurred obsidian): the active page
 * title on the left, compact controls on the right.
 *
 * Mobile ergonomics (<640px): only the page title, Privacy Mode
 * toggle, Settings gear, and Wallet Switcher stay in the bar — every
 * touch target is at least 40×40px. The gas pill moves to the Live
 * status row below (see App.tsx), and the Command trigger hides
 * (Ctrl+K is a keyboard feature; navigation on mobile lives in the
 * bottom tab bar). On sm+ the gas pill and Command trigger return
 * to the bar.
 */
export default function Topbar({
  view,
  gasFees,
  gasLive = false,
  gasCached = false,
  prices = null,
  onPriceAlert,
  watchlist,
  onWalletClick,
  onOpenPalette,
  onOpenSettings,
}: TopbarProps) {
  const meta = getViewMeta(view);
  const { privateMode, togglePrivacy } = usePrivacy();

  return (
    <header className="sticky top-0 z-30 border-b border-line bg-bg/80 backdrop-blur-xl">
      <div className="mx-auto flex h-14 max-w-6xl items-center gap-2 px-4 sm:px-6">
        <h1 className="min-w-0 flex-1 truncate text-base font-semibold text-white">
          {meta.label}
        </h1>

        {/* Live gas pill — sm+ only; on mobile it lives in the Live
            status row under the header (same component, no logic
            duplicated). */}
        <div className="hidden sm:block">
          <GasPill
            gasFees={gasFees}
            gasLive={gasLive}
            gasCached={gasCached}
            prices={prices}
            onPriceAlert={onPriceAlert}
          />
        </div>

        {/* Command palette trigger — sm+ only. */}
        <button
          onClick={onOpenPalette}
          title="Quick commands (Ctrl+K / Cmd+K)"
          aria-label="Open quick commands"
          className="hidden min-h-10 items-center gap-2 rounded-lg border border-line bg-surface px-3 py-2 text-xs font-medium text-slate-300 transition-colors duration-150 hover:border-white/15 hover:bg-surface-2 hover:text-white sm:flex"
        >
          <Command className="h-4 w-4 text-accent" />
          <span className="hidden lg:inline">Command</span>
          <kbd className="hidden rounded-md border border-line bg-bg px-1.5 py-0.5 font-mono text-[10px] text-muted lg:inline">
            Ctrl K
          </kbd>
        </button>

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
          className={`flex min-h-10 min-w-10 items-center justify-center rounded-lg border p-2 transition-colors duration-150 ${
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
          className="flex min-h-10 min-w-10 items-center justify-center rounded-lg border border-line bg-surface p-2 text-slate-300 transition-colors duration-150 hover:bg-surface-2 hover:text-white"
        >
          <Settings className="h-4 w-4" />
        </button>

        {/* Multi-wallet switcher — connected / watchlist / aggregated. */}
        <WalletSwitcher
          {...watchlist}
          onOpenWalletModal={onWalletClick}
          onOpenSettings={onOpenSettings}
        />
      </div>
    </header>
  );
}
