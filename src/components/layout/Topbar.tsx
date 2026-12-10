import { Command, Eye, EyeOff, Menu, RefreshCw, Search } from 'lucide-react';
import { GAS_FEES } from '../../data';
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

        {/* Live gas pill — ETH gwei + congestion status dot. */}
        {ethGas && level && (
          <button
            onClick={onOpenPalette}
            title={`Gas Ethereum ${ethGas.gasPriceGwei} gwei — ${GAS_LEVEL[level].label}${gasLive ? ' (live)' : ' (snapshot)'} — klik untuk perintah cepat`}
            className="hidden items-center gap-2 rounded-xl border border-line bg-surface px-3.5 py-2 font-mono text-xs md:flex"
          >
            <span
              className={`h-2 w-2 rounded-full ${GAS_LEVEL[level].dot} ${
                gasLive ? 'animate-pulse' : ''
              }`}
            />
            <span className="text-muted">Gas</span>
            <b className="font-semibold tabular-nums text-ink">
              {ethGas.gasPriceGwei} gwei
            </b>
            <span className="text-muted">· {GAS_LEVEL[level].label}</span>
          </button>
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
