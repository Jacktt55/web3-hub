import { useEffect, useRef, useState } from 'react';
import {
  BellRing,
  Command,
  Eye,
  EyeOff,
  Menu,
  RefreshCw,
  Search,
} from 'lucide-react';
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
  query: string;
  onQueryChange: (query: string) => void;
  onRefresh: () => void;
  onMenuClick: () => void;
  /** Gas rows for the pill — live when the hook has answered. */
  gasFees?: readonly GasFee[];
  /** True when at least one gas row comes from a live RPC read. */
  gasLive?: boolean;
  /** Multi-wallet watchlist state + actions for the switcher pill. */
  watchlist: WalletSwitcherProps;
  /** Opens the Connect Wallet modal. */
  onWalletClick: () => void;
  /** Opens the quick command palette (Ctrl+K / Cmd+K). */
  onOpenPalette: () => void;
}

type GasLevel = 'low' | 'medium' | 'high';

const GAS_LEVEL: Record<GasLevel, { dot: string; label: string }> = {
  low: { dot: 'bg-profit', label: 'Rendah' },
  medium: { dot: 'bg-amber', label: 'Sedang' },
  high: { dot: 'bg-loss', label: 'Tinggi' },
};

/** Ethereum gwei → low / medium / high congestion. */
function gasLevel(gwei: number): GasLevel {
  if (gwei < 15) return 'low';
  if (gwei < 40) return 'medium';
  return 'high';
}

export default function Topbar({
  view,
  query,
  onQueryChange,
  onRefresh,
  onMenuClick,
  gasFees = GAS_FEES,
  gasLive = false,
  watchlist,
  onWalletClick,
  onOpenPalette,
}: TopbarProps) {
  const meta = getViewMeta(view);
  const { privateMode, togglePrivacy } = usePrivacy();
  const ethGas = gasFees.find((g) => g.chain === 'ethereum');
  const level = ethGas ? gasLevel(ethGas.gasPriceGwei) : null;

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
    <header className="sticky top-0 z-30 border-b border-line bg-bg/90 backdrop-blur-xl">
      <div className="mx-auto flex h-16 max-w-[1440px] items-center gap-2.5 px-4 lg:px-8">
        <button
          onClick={onMenuClick}
          aria-label="Buka menu"
          className="rounded-xl border border-line bg-surface p-2.5 text-slate-300 hover:bg-surface-2 lg:hidden"
        >
          <Menu className="h-5 w-5" />
        </button>

        <div className="relative min-w-0 max-w-[380px] flex-1">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
          <input
            value={query}
            onChange={(e) => onQueryChange(e.target.value)}
            type="text"
            placeholder={`Cari di ${meta.label}…`}
            aria-label="Cari"
            className="w-full rounded-xl border border-line bg-surface py-2.5 pl-10 pr-3 text-sm text-ink placeholder:text-muted focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/25"
          />
        </div>

        {/* Live gas pill — ETH gwei + congestion dot. Click opens the
            gas alert popover (target threshold, persisted locally). */}
        {ethGas && level && (
          <div className="relative hidden md:block" ref={gasPopoverRef}>
            <button
              onClick={() => setGasPopoverOpen((o) => !o)}
              aria-expanded={gasPopoverOpen}
              aria-label="Gas alert settings"
              title={`Gas Ethereum ${ethGas.gasPriceGwei} gwei — ${GAS_LEVEL[level].label}${gasLive ? ' (live)' : ' (snapshot)'} — klik untuk atur alert gas`}
              className={`flex items-center gap-2 rounded-xl border px-3.5 py-2 font-mono text-xs transition-colors ${
                gasAlert.alertActive
                  ? 'border-profit/60 bg-profit/10 text-ink'
                  : 'border-line bg-surface text-ink hover:border-accent/50'
              }`}
            >
              <span
                className={`h-2 w-2 rounded-full ${GAS_LEVEL[level].dot} ${
                  gasLive || gasAlert.alertActive ? 'animate-pulse' : ''
                }`}
              />
              <span className="text-muted">Gas</span>
              <b className="font-semibold tabular-nums text-ink">
                {ethGas.gasPriceGwei} gwei
              </b>
              <span className="text-muted">· {GAS_LEVEL[level].label}</span>
              {gasAlert.alertActive && (
                <BellRing className="h-3.5 w-3.5 animate-pulse text-profit" />
              )}
              {gasAlert.settings.enabled && !gasAlert.alertActive && (
                <span className="rounded-md border border-line bg-bg px-1.5 py-0.5 font-mono text-[10px] text-muted">
                  ≤ {gasAlert.settings.thresholdGwei} gwei
                </span>
              )}
            </button>

            {gasPopoverOpen && (
              <>
                <button
                  aria-label="Tutup popover gas"
                  onClick={() => setGasPopoverOpen(false)}
                  className="fixed inset-0 z-40 cursor-default"
                />
                <div className="absolute right-0 z-50 mt-2 w-72 rounded-2xl border border-line bg-surface p-4 shadow-2xl shadow-black/50">
                  <p className="text-sm font-bold text-white">Gas Alert</p>
                  <p className="mt-0.5 text-xs text-muted">
                    Beri tahu saya saat gas ETH turun ke target.
                  </p>

                  <div className="mt-3 flex items-center justify-between gap-3 rounded-xl border border-line bg-bg px-3 py-2.5">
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
                        aria-label="Target gas alert dalam gwei"
                        className="w-16 rounded-lg border border-line bg-surface px-2 py-1 text-center font-mono text-sm tabular-nums text-ink focus:border-accent focus:outline-none"
                      />
                      <span className="font-mono text-xs text-muted">
                        gwei
                      </span>
                    </span>
                  </div>
                  <p className="mt-1.5 text-[11px] text-faint">
                    Rentang {GAS_ALERT_MIN}–{GAS_ALERT_MAX} gwei · gas saat
                    ini {ethGas.gasPriceGwei} gwei
                    {gasLive ? ' (live)' : ' (snapshot)'}
                  </p>

                  <button
                    onClick={() =>
                      void gasAlert.setEnabled(!gasAlert.settings.enabled)
                    }
                    aria-pressed={gasAlert.settings.enabled}
                    className={`mt-3 flex w-full items-center justify-between rounded-xl border px-3 py-2.5 text-sm font-semibold transition-colors ${
                      gasAlert.settings.enabled
                        ? 'border-profit/50 bg-profit/10 text-profit'
                        : 'border-line bg-bg text-slate-300 hover:border-accent/50 hover:text-white'
                    }`}
                  >
                    <span>
                      {gasAlert.settings.enabled
                        ? 'Alert aktif'
                        : 'Alert mati'}
                    </span>
                    <span
                      className={`relative h-5 w-9 rounded-full transition-colors ${
                        gasAlert.settings.enabled
                          ? 'bg-profit'
                          : 'bg-surface-2'
                      }`}
                    >
                      <span
                        className={`absolute top-0.5 h-4 w-4 rounded-full bg-white transition-all ${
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
                        Notifikasi diblokir di browser — izinkan notifikasi
                        untuk situs ini di pengaturan browser agar alert
                        muncul.
                      </p>
                    )}
                  {gasAlert.settings.enabled &&
                    gasAlert.permission === 'unsupported' && (
                      <p className="mt-2 rounded-lg border border-line bg-bg px-3 py-2 text-xs text-muted">
                        Browser ini tidak mendukung Web Notifications — alert
                        hanya tampil sebagai pulse di pill gas.
                      </p>
                    )}
                  <p className="mt-2 text-[11px] leading-relaxed text-faint">
                    Notifikasi maksimal 1× per 30 menit per penurunan di
                    bawah target. Pengaturan tersimpan di browser ini saja.
                  </p>
                </div>
              </>
            )}
          </div>
        )}

        {/* Command palette trigger. */}
        <button
          onClick={onOpenPalette}
          title="Perintah cepat (Ctrl+K / Cmd+K)"
          aria-label="Buka perintah cepat"
          className="hidden items-center gap-2 rounded-xl border border-line bg-surface px-3 py-2.5 text-xs font-medium text-slate-300 transition-colors hover:border-accent/50 hover:bg-surface-2 hover:text-white sm:flex"
        >
          <Command className="h-4 w-4 text-accent-2" />
          <span className="hidden lg:inline">Perintah</span>
          <kbd className="rounded-md border border-line bg-bg px-1.5 py-0.5 font-mono text-[10px] text-muted">
            Ctrl K
          </kbd>
        </button>

        {/* Privacy mode toggle — masks all fiat/token balances. */}
        <button
          onClick={togglePrivacy}
          title={
            privateMode
              ? 'Mode privasi aktif — klik untuk menampilkan saldo'
              : 'Mode privasi — klik untuk menyembunyikan saldo'
          }
          aria-label={
            privateMode ? 'Matikan mode privasi' : 'Nyalakan mode privasi'
          }
          aria-pressed={privateMode}
          className={`rounded-xl border p-2.5 transition-colors ${
            privateMode
              ? 'border-accent/50 bg-accent/15 text-accent-2'
              : 'border-line bg-surface text-slate-300 hover:bg-surface-2 hover:text-white'
          }`}
        >
          {privateMode ? (
            <EyeOff className="h-4 w-4" />
          ) : (
            <Eye className="h-4 w-4" />
          )}
        </button>

        <button
          onClick={onRefresh}
          className="flex items-center gap-2 rounded-xl border border-line bg-surface px-3 py-2.5 text-xs font-medium text-slate-300 transition-colors hover:border-accent/50 hover:bg-surface-2 hover:text-white"
        >
          <RefreshCw className="h-4 w-4 text-accent-2" />
          <span className="hidden sm:inline">Segarkan</span>
        </button>

        {/* Multi-wallet switcher — connected / watchlist / aggregated. */}
        <WalletSwitcher {...watchlist} onOpenWalletModal={onWalletClick} />
      </div>
    </header>
  );
}
