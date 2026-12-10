import { useEffect, useRef, useState } from 'react';
import { BellRing, Command, Eye, EyeOff } from 'lucide-react';
import { GAS_FEES } from '../../data';
import {
  GAS_ALERT_MAX,
  GAS_ALERT_MIN,
  useGasAlert,
} from '../../lib/gasAlert';
import { usePrivacy } from '../../lib/privacy';
import { getViewMeta } from '../../lib/router';
import type { GasFee, View } from '../../types';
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
  /** Multi-wallet watchlist state + actions for the switcher pill. */
  watchlist: WalletSwitcherProps;
  /** Opens the Connect Wallet modal. */
  onWalletClick: () => void;
  /** Opens the quick command palette (Ctrl+K / Cmd+K). */
  onOpenPalette: () => void;
}

type GasLevel = 'low' | 'medium' | 'high';

const GAS_LEVEL: Record<GasLevel, { dot: string; label: string }> = {
  low: { dot: 'bg-profit', label: 'Low' },
  medium: { dot: 'bg-amber', label: 'Medium' },
  high: { dot: 'bg-loss', label: 'High' },
};

/** Ethereum gwei → low / medium / high congestion. */
function gasLevel(gwei: number): GasLevel {
  if (gwei < 15) return 'low';
  if (gwei < 40) return 'medium';
  return 'high';
}

/**
 * Minimal top utility bar (h-14, blurred obsidian): the active page
 * title on the left, four compact controls on the right — wallet
 * switcher, gas pill, privacy eye, ⌘K. No search field, no refresh
 * button: discovery lives in the command palette, data refreshes
 * itself on the live polling loops.
 */
export default function Topbar({
  view,
  gasFees = GAS_FEES,
  gasLive = false,
  gasCached = false,
  watchlist,
  onWalletClick,
  onOpenPalette,
}: TopbarProps) {
  const meta = getViewMeta(view);
  const { privateMode, togglePrivacy } = usePrivacy();
  const ethGas = gasFees.find((g) => g.chain === 'ethereum');
  const level = ethGas ? gasLevel(ethGas.gasPriceGwei) : null;
  /** Three-way gas freshness, aligned with the Gas Tracker badge. */
  const gasState: 'live' | 'cached' | 'seed' = gasLive
    ? 'live'
    : gasCached
      ? 'cached'
      : 'seed';

  /** Local gas threshold alert — watches the live ETH gas feed. */
  const gasAlert = useGasAlert(
    ethGas ? ethGas.gasPriceGwei : null,
    gasLive,
  );
  const [gasPopoverOpen, setGasPopoverOpen] = useState(false);
  const gasPopoverRef = useRef<HTMLDivElement>(null);

  // Close the gas popover on Escape.
  useEffect(() => {
    if (!gasPopoverOpen) return;
    function onKey(e: KeyboardEvent): void {
      if (e.key === 'Escape') setGasPopoverOpen(false);
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [gasPopoverOpen]);

  return (
    <header className="sticky top-0 z-30 border-b border-line bg-bg/80 backdrop-blur-xl">
      <div className="mx-auto flex h-14 max-w-6xl items-center gap-2 px-4 sm:px-6">
        <h1 className="min-w-0 flex-1 truncate text-base font-semibold text-white">
          {meta.label}
        </h1>

        {/* Live gas pill — ETH gwei + congestion dot. Click opens the
            gas alert popover (target threshold, persisted locally). */}
        {ethGas && level && (
          <div className="relative" ref={gasPopoverRef}>
            <button
              onClick={() => setGasPopoverOpen((o) => !o)}
              aria-expanded={gasPopoverOpen}
              aria-label="Gas alert settings"
              title={`Ethereum gas ${ethGas.gasPriceGwei} gwei — ${GAS_LEVEL[level].label} (${gasState}) — click to set a gas alert`}
              className={`flex items-center gap-2 rounded-lg border px-3 py-2 font-mono text-xs transition-colors duration-150 ${
                gasAlert.alertActive
                  ? 'border-profit/60 bg-profit/10 text-ink'
                  : 'border-line bg-surface text-ink hover:border-white/15'
              }`}
            >
              <span
                className={`h-2 w-2 rounded-full ${GAS_LEVEL[level].dot} ${
                  gasState === 'live' || gasAlert.alertActive
                    ? 'animate-pulse'
                    : ''
                }`}
              />
              <b className="font-semibold tabular-nums text-ink">
                {ethGas.gasPriceGwei} gwei
              </b>
              <span className="hidden text-muted sm:inline">
                · {GAS_LEVEL[level].label}
              </span>
              {gasAlert.alertActive && (
                <BellRing className="h-3.5 w-3.5 animate-pulse text-profit" />
              )}
              {gasAlert.settings.enabled && !gasAlert.alertActive && (
                <span className="hidden rounded-md border border-line bg-bg px-1.5 py-0.5 font-mono text-[10px] text-muted md:inline">
                  ≤ {gasAlert.settings.thresholdGwei} gwei
                </span>
              )}
            </button>

            {gasPopoverOpen && (
              <>
                <button
                  aria-label="Close gas popover"
                  onClick={() => setGasPopoverOpen(false)}
                  className="fixed inset-0 z-40 cursor-default"
                />
                <div className="anim-fade absolute right-0 z-50 mt-2 w-72 rounded-xl border border-line bg-surface p-4">
                  <p className="text-sm font-bold text-white">Gas Alert</p>
                  <p className="mt-0.5 text-xs text-muted">
                    Notify me when ETH gas drops to target.
                  </p>

                  <div className="mt-3 flex items-center justify-between gap-3 rounded-lg border border-line bg-bg px-3 py-2.5">
                    <span className="text-sm font-medium text-slate-200">
                      Notify me when ETH gas ≤
                    </span>
                    <span className="flex items-center gap-1">
                      <input
                        value={gasAlert.settings.thresholdGwei}
                        onChange={(e) => {
                          const n = Number.parseInt(e.target.value, 10);
                          if (Number.isFinite(n)) {
                            gasAlert.setThreshold(n);
                          }
                        }}
                        inputMode="numeric"
                        aria-label="Gas alert target in gwei"
                        className="w-16 rounded-lg border border-line bg-surface px-2 py-1 text-center font-mono text-sm tabular-nums text-ink focus:border-accent focus:outline-none"
                      />
                      <span className="font-mono text-xs text-muted">
                        gwei
                      </span>
                    </span>
                  </div>
                  <p className="mt-1.5 text-[11px] text-faint">
                    Range {GAS_ALERT_MIN}–{GAS_ALERT_MAX} gwei · current gas{' '}
                    {ethGas.gasPriceGwei} gwei ({gasState})
                  </p>

                  <button
                    onClick={() =>
                      void gasAlert.setEnabled(!gasAlert.settings.enabled)
                    }
                    aria-pressed={gasAlert.settings.enabled}
                    className={`mt-3 flex w-full items-center justify-between rounded-lg border px-3 py-2.5 text-sm font-semibold transition-colors duration-150 ${
                      gasAlert.settings.enabled
                        ? 'border-profit/50 bg-profit/10 text-profit'
                        : 'border-line bg-bg text-slate-300 hover:border-white/15 hover:text-white'
                    }`}
                  >
                    <span>
                      {gasAlert.settings.enabled
                        ? 'Alert on'
                        : 'Alert off'}
                    </span>
                    <span
                      className={`relative h-5 w-9 rounded-full transition-colors duration-150 ${
                        gasAlert.settings.enabled
                          ? 'bg-profit'
                          : 'bg-surface-2'
                      }`}
                    >
                      <span
                        className={`absolute top-0.5 h-4 w-4 rounded-full bg-white transition-all duration-150 ${
                          gasAlert.settings.enabled
                            ? 'left-[18px]'
                            : 'left-0.5'
                        }`}
                      />
                    </span>
                  </button>

                  {gasAlert.settings.enabled &&
                    gasAlert.permission === 'denied' && (
                      <p className="mt-2 rounded-lg border border-loss/40 bg-loss/10 px-3 py-2 text-xs text-loss">
                        Notifications are blocked in this browser — allow notifications for this site in browser settings so alerts can appear.
                      </p>
                    )}
                  {gasAlert.settings.enabled &&
                    gasAlert.permission === 'unsupported' && (
                      <p className="mt-2 rounded-lg border border-line bg-bg px-3 py-2 text-xs text-muted">
                        This browser does not support Web Notifications — the alert only shows as a pulse on the gas pill.
                      </p>
                    )}
                  <p className="mt-2 text-[11px] leading-relaxed text-faint">
                    At most 1 notification per 30 minutes per drop below target. Settings are stored in this browser only.
                  </p>
                </div>
              </>
            )}
          </div>
        )}

        {/* Command palette trigger. */}
        <button
          onClick={onOpenPalette}
          title="Quick commands (Ctrl+K / Cmd+K)"
          aria-label="Buka perintah cepat"
          className="flex items-center gap-2 rounded-lg border border-line bg-surface px-3 py-2 text-xs font-medium text-slate-300 transition-colors duration-150 hover:border-white/15 hover:bg-surface-2 hover:text-white"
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
          className={`rounded-lg border p-2 transition-colors duration-150 ${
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

        {/* Multi-wallet switcher — connected / watchlist / aggregated. */}
        <WalletSwitcher {...watchlist} onOpenWalletModal={onWalletClick} />
      </div>
    </header>
  );
}
