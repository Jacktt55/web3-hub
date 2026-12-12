import { useEffect, useRef, useState } from 'react';
import { BellRing } from 'lucide-react';
import {
  GAS_ALERT_MAX,
  GAS_ALERT_MIN,
  useGasAlert,
} from '../../lib/gasAlert';
import {
  PRICE_ALERT_TOKENS,
  targetDisplayToUsd,
  targetUsdToDisplay,
  usePriceAlert,
  type PriceAlertCondition,
  type PriceAlertToken,
} from '../../lib/priceAlert';
import { useSettings } from '../../lib/settings';
import type { GasFee } from '../../types';

interface GasPillProps {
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
  /** Changes on sidebar navigation — auto-closes the popover. */
  closeSignal?: unknown;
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
 * Live gas pill — ETH gwei + congestion dot. Click opens the gas
 * alert popover (target threshold, persisted locally). Rendered in
 * two places (top header on sm+ screens, Live status row on mobile)
 * — the gas-alert hook is safe to mount twice: its notification
 * cooldown is re-read from localStorage on every check, so two
 * instances can never fire the same alert twice.
 */
export default function GasPill({
  gasFees = [],
  gasLive = false,
  gasCached = false,
  prices = null,
  onPriceAlert,
  closeSignal,
}: GasPillProps) {
  const { settings: appSettings, fxRates, formatMoney } = useSettings();
  const baseCurrency = appSettings.baseCurrency;
  const ethGas = gasFees.find((g) => g.chain === 'ethereum');
  const level = ethGas ? gasLevel(ethGas.gasPriceGwei) : null;
  /** Gas freshness, aligned with the Gas Tracker badge. */
  const gasState: 'live' | 'cached' =
    gasLive && !gasCached ? 'live' : 'cached';

  /** Local gas threshold alert — watches the live ETH gas feed. */
  const gasAlert = useGasAlert(
    ethGas ? ethGas.gasPriceGwei : null,
    gasLive,
  );
  /** Local price threshold alert — watches the live DefiLlama prices. */
  const priceAlert = usePriceAlert(prices, onPriceAlert);
  const [alertTab, setAlertTab] = useState<'gas' | 'price'>('gas');
  const [targetText, setTargetText] = useState('');

  // Seed the target input (display currency) when the popover opens
  // or the display currency changes — not on every keystroke, so
  // typing is never fought by re-formatting.
  useEffect(() => {
    const display = targetUsdToDisplay(
      priceAlert.settings.targetUsd,
      baseCurrency,
      fxRates,
    );
    setTargetText(
      display > 0
        ? String(
            Math.round(display * (baseCurrency === 'IDR' ? 1 : 1e6)) /
              (baseCurrency === 'IDR' ? 1 : 1e6),
          )
        : '',
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [baseCurrency]);

  const anyAlertArmed = gasAlert.settings.enabled || priceAlert.armed;
  const [gasPopoverOpen, setGasPopoverOpen] = useState(false);
  const gasPopoverRef = useRef<HTMLDivElement>(null);

  // Auto-close on sidebar navigation (render-adjust pattern).
  const [prevCloseSignal, setPrevCloseSignal] = useState(closeSignal);
  if (prevCloseSignal !== closeSignal) {
    setPrevCloseSignal(closeSignal);
    setGasPopoverOpen(false);
  }

  // Close the gas popover on Escape.
  useEffect(() => {
    if (!gasPopoverOpen) return;
    function onKey(e: KeyboardEvent): void {
      if (e.key === 'Escape') setGasPopoverOpen(false);
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [gasPopoverOpen]);

  if (!ethGas || !level) return null;

  return (
    <div className="relative" ref={gasPopoverRef}>
      <button
        onClick={() => setGasPopoverOpen((o) => !o)}
        aria-expanded={gasPopoverOpen}
        aria-label="Gas and price alert settings"
        title={`Ethereum gas ${ethGas.gasPriceGwei} gwei — ${GAS_LEVEL[level].label} (${gasState}) — click to set gas / price alerts${anyAlertArmed ? ' (alert armed)' : ''}`}
        className={`relative flex min-h-10 shrink-0 items-center gap-2 whitespace-nowrap rounded-lg border px-3 py-2 font-mono text-xs transition-colors duration-150 ${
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
        {anyAlertArmed && (
          <span
            aria-hidden="true"
            title="An alert is armed"
            className="absolute -right-1 -top-1 h-2.5 w-2.5 rounded-full border-2 border-bg bg-accent"
          />
        )}
      </button>

      {gasPopoverOpen && (
        <>
          <button
            aria-label="Close gas popover"
            onClick={() => setGasPopoverOpen(false)}
            className="fixed inset-0 z-40 cursor-default"
          />
          <div className="anim-fade absolute right-0 z-50 mt-2 w-72 rounded-xl border border-line bg-surface-solid p-4 shadow-2xl shadow-black/60">
            <div
              role="tablist"
              aria-label="Alert type"
              className="flex rounded-lg border border-line bg-bg p-0.5"
            >
              {(
                [
                  { id: 'gas', label: 'Gas Alert' },
                  { id: 'price', label: 'Price Alert' },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  role="tab"
                  aria-selected={alertTab === t.id}
                  onClick={() => setAlertTab(t.id)}
                  className={`flex-1 rounded-md px-2 py-1.5 text-xs font-semibold transition-colors duration-150 ${
                    alertTab === t.id
                      ? 'bg-surface-2 text-white'
                      : 'text-muted hover:text-white'
                  }`}
                >
                  {t.label}
                  {t.id === 'gas' && gasAlert.settings.enabled && (
                    <span className="ml-1.5 inline-block h-1.5 w-1.5 rounded-full bg-accent align-middle" />
                  )}
                  {t.id === 'price' && priceAlert.armed && (
                    <span className="ml-1.5 inline-block h-1.5 w-1.5 rounded-full bg-accent align-middle" />
                  )}
                </button>
              ))}
            </div>

            {alertTab === 'gas' ? (
              <>
            <p className="mt-3 text-sm font-bold text-white">Gas Alert</p>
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
                <span className="font-mono text-xs text-muted">gwei</span>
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
                {gasAlert.settings.enabled ? 'Alert on' : 'Alert off'}
              </span>
              <span
                className={`relative h-5 w-9 rounded-full transition-colors duration-150 ${
                  gasAlert.settings.enabled ? 'bg-accent' : 'bg-surface-2'
                }`}
              >
                <span
                  className={`absolute top-0.5 h-4 w-4 rounded-full bg-white transition-all duration-150 ${
                    gasAlert.settings.enabled ? 'left-[18px]' : 'left-0.5'
                  }`}
                />
              </span>
            </button>

            {gasAlert.settings.enabled &&
              gasAlert.permission === 'denied' && (
                <p className="mt-2 rounded-lg border border-loss/40 bg-loss/10 px-3 py-2 text-xs text-loss">
                  Notifications are blocked in this browser — allow
                  notifications for this site in browser settings so alerts
                  can appear.
                </p>
              )}
            {gasAlert.settings.enabled &&
              gasAlert.permission === 'unsupported' && (
                <p className="mt-2 rounded-lg border border-line bg-bg px-3 py-2 text-xs text-muted">
                  This browser does not support Web Notifications — the alert
                  only shows as a pulse on the gas pill.
                </p>
              )}
            <p className="mt-2 text-[11px] leading-relaxed text-faint">
              At most 1 notification per 30 minutes per drop below target.
              Settings are stored in this browser only.
            </p>
              </>
            ) : (
              <>
                <p className="mt-3 text-sm font-bold text-white">
                  Price Alert
                </p>
                <p className="mt-0.5 text-xs text-muted">
                  Notify me when a token crosses my target price.
                </p>

                <div
                  className="mt-3 flex flex-wrap gap-1.5"
                  role="group"
                  aria-label="Price alert token"
                >
                  {PRICE_ALERT_TOKENS.map((token) => (
                    <button
                      key={token}
                      onClick={() =>
                        priceAlert.setToken(token as PriceAlertToken)
                      }
                      aria-pressed={priceAlert.settings.token === token}
                      className={`rounded-lg border px-2.5 py-1.5 font-mono text-xs font-semibold transition-colors duration-150 ${
                        priceAlert.settings.token === token
                          ? 'border-accent/60 bg-accent/15 text-white'
                          : 'border-line bg-bg text-muted hover:border-white/15 hover:text-white'
                      }`}
                    >
                      {token}
                    </button>
                  ))}
                </div>

                <div className="mt-2.5 flex items-center justify-between gap-3 rounded-lg border border-line bg-bg px-3 py-2.5">
                  <span className="flex overflow-hidden rounded-lg border border-line">
                    {(
                      [
                        { id: 'above', label: 'Above ≥' },
                        { id: 'below', label: 'Below ≤' },
                      ] as const
                    ).map((c) => (
                      <button
                        key={c.id}
                        onClick={() =>
                          priceAlert.setCondition(
                            c.id as PriceAlertCondition,
                          )
                        }
                        aria-pressed={priceAlert.settings.condition === c.id}
                        className={`px-2 py-1 text-xs font-semibold transition-colors duration-150 ${
                          priceAlert.settings.condition === c.id
                            ? 'bg-surface-2 text-white'
                            : 'text-muted hover:text-white'
                        }`}
                      >
                        {c.label}
                      </button>
                    ))}
                  </span>
                  <span className="flex items-center gap-1">
                    <input
                      value={targetText}
                      onChange={(e) => {
                        setTargetText(e.target.value);
                        const n = Number.parseFloat(
                          e.target.value.replace(/,/g, ''),
                        );
                        if (Number.isFinite(n) && n > 0) {
                          priceAlert.setTargetUsd(
                            targetDisplayToUsd(n, baseCurrency, fxRates),
                          );
                        } else if (e.target.value.trim() === '') {
                          priceAlert.setTargetUsd(0);
                        }
                      }}
                      inputMode="decimal"
                      placeholder="Target"
                      aria-label={`Price alert target in ${baseCurrency}`}
                      className="w-24 rounded-lg border border-line bg-surface px-2 py-1 text-right font-mono text-sm tabular-nums text-ink focus:border-accent focus:outline-none"
                    />
                    <span className="font-mono text-xs text-muted">
                      {baseCurrency}
                    </span>
                  </span>
                </div>
                <p className="mt-1.5 text-[11px] text-faint">
                  {prices?.[priceAlert.settings.token] !== undefined
                    ? `Current ${priceAlert.settings.token} ${formatMoney(prices[priceAlert.settings.token])} · target stored in USD`
                    : `Waiting for live ${priceAlert.settings.token} price…`}
                </p>

                <button
                  onClick={() =>
                    void priceAlert.setEnabled(!priceAlert.settings.enabled)
                  }
                  disabled={
                    !priceAlert.settings.enabled &&
                    priceAlert.settings.targetUsd <= 0
                  }
                  aria-pressed={priceAlert.settings.enabled}
                  className={`mt-3 flex w-full items-center justify-between rounded-lg border px-3 py-2.5 text-sm font-semibold transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-50 ${
                    priceAlert.settings.enabled
                      ? 'border-profit/50 bg-profit/10 text-profit'
                      : 'border-line bg-bg text-slate-300 hover:border-white/15 hover:text-white'
                  }`}
                >
                  <span>
                    {priceAlert.triggered
                      ? 'Triggered — paused'
                      : priceAlert.settings.enabled
                        ? 'Alert on'
                        : 'Enable Alert'}
                  </span>
                  <span
                    className={`relative h-5 w-9 rounded-full transition-colors duration-150 ${
                      priceAlert.settings.enabled
                        ? 'bg-accent'
                        : 'bg-surface-2'
                    }`}
                  >
                    <span
                      className={`absolute top-0.5 h-4 w-4 rounded-full bg-white transition-all duration-150 ${
                        priceAlert.settings.enabled
                          ? 'left-[18px]'
                          : 'left-0.5'
                      }`}
                    />
                  </span>
                </button>

                {priceAlert.triggered && (
                  <p className="mt-2 rounded-lg border border-amber/40 bg-amber/10 px-3 py-2 text-xs text-amber">
                    Target reached — alert paused so it does not spam.
                    Toggle off and on, or edit the target, to re-arm.
                  </p>
                )}
                {priceAlert.settings.enabled &&
                  priceAlert.permission === 'denied' && (
                    <p className="mt-2 rounded-lg border border-loss/40 bg-loss/10 px-3 py-2 text-xs text-loss">
                      Notifications are blocked in this browser — the alert
                      still shows as an in-app toast.
                    </p>
                  )}
                {priceAlert.settings.enabled &&
                  priceAlert.permission === 'unsupported' && (
                    <p className="mt-2 rounded-lg border border-line bg-bg px-3 py-2 text-xs text-muted">
                      This browser does not support Web Notifications — the
                      alert shows as an in-app toast only.
                    </p>
                  )}
                <p className="mt-2 text-[11px] leading-relaxed text-faint">
                  Checked on every live price refresh. Fires once per
                  crossing, then pauses. Settings are stored in this
                  browser only.
                </p>
              </>
            )}
          </div>
        </>
      )}
    </div>
  );
}
