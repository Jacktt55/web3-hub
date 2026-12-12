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
import { useLanguage } from '../../i18n/useLanguage';
import type { TranslationKey } from '../../i18n/translations';
import { useSettings } from '../../lib/settings';
import type { GasFee } from '../../types';

interface GasPillProps {
  /** Gas rows for the pill, live when the hook has answered. */
  gasFees?: readonly GasFee[];
  /** True when at least one gas row comes from a live RPC read. */
  gasLive?: boolean;
  /** True when gas rows come from the localStorage cache (rate-limit). */
  gasCached?: boolean;
  /** Live USD prices by symbol for the Price Alert tab. */
  prices?: Record<string, number> | null;
  /** In-app toast sink for a fired Price Alert. */
  onPriceAlert?: (message: string) => void;
  /** Changes on sidebar navigation, auto-closes the popover. */
  closeSignal?: unknown;
}

type GasLevel = 'low' | 'medium' | 'high';

const GAS_LEVEL: Record<
  GasLevel,
  { dot: string; labelKey: TranslationKey }
> = {
  low: { dot: 'bg-profit', labelKey: 'layout.gas.levelLow' },
  medium: { dot: 'bg-amber', labelKey: 'layout.gas.levelMedium' },
  high: { dot: 'bg-loss', labelKey: 'layout.gas.levelHigh' },
};

/** Ethereum gwei → low / medium / high congestion. */
function gasLevel(gwei: number): GasLevel {
  if (gwei < 15) return 'low';
  if (gwei < 40) return 'medium';
  return 'high';
}

/**
 * Live gas pill, ETH gwei + congestion dot. Click opens the gas
 * alert popover (target threshold, persisted locally). Rendered in
 * two places (top header on sm+ screens, Live status row on mobile)
 *, the gas-alert hook is safe to mount twice: its notification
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
  const { t } = useLanguage();
  const { settings: appSettings, fxRates, formatMoney } = useSettings();
  const baseCurrency = appSettings.baseCurrency;
  const ethGas = gasFees.find((g) => g.chain === 'ethereum');
  const level = ethGas ? gasLevel(ethGas.gasPriceGwei) : null;
  /** Gas freshness, aligned with the Gas Tracker badge. */
  const gasState: 'live' | 'cached' =
    gasLive && !gasCached ? 'live' : 'cached';

  /** Local gas threshold alert, watches the live ETH gas feed. */
  const gasAlert = useGasAlert(
    ethGas ? ethGas.gasPriceGwei : null,
    gasLive,
  );
  /** Local price threshold alert, watches the live DefiLlama prices. */
  const priceAlert = usePriceAlert(prices, onPriceAlert);
  const [alertTab, setAlertTab] = useState<'gas' | 'price'>('gas');
  const [targetText, setTargetText] = useState('');

  // Seed the target input (display currency) when the popover opens
  // or the display currency changes, not on every keystroke, so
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
        aria-label={t('layout.gas.ariaSettings')}
        title={`${t('layout.gas.title', {
          gwei: ethGas.gasPriceGwei,
          level: t(GAS_LEVEL[level].labelKey),
          state: t(
            gasState === 'live' ? 'layout.gas.live' : 'layout.gas.cached',
          ),
        })}${anyAlertArmed ? t('layout.gas.titleArmedSuffix') : ''}`}
        className={`relative flex min-h-10 shrink-0 items-center gap-2 whitespace-nowrap rounded-lg border px-3 py-2 font-mono text-xs transition-colors duration-150 ${
          gasAlert.alertActive
            ? 'border-profit/60 bg-profit/10 text-ink'
            : 'border-line bg-surface text-ink hover:border-line-strong'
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
          · {t(GAS_LEVEL[level].labelKey)}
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
            title={t('layout.gas.alertArmedTitle')}
            className="absolute -right-1 -top-1 h-2.5 w-2.5 rounded-full border-2 border-bg bg-accent"
          />
        )}
      </button>

      {gasPopoverOpen && (
        <>
          <button
            aria-label={t('layout.gas.closePopover')}
            onClick={() => setGasPopoverOpen(false)}
            className="fixed inset-0 z-40 cursor-default"
          />
          <div className="anim-fade absolute right-0 z-50 mt-2 w-72 rounded-xl border border-line bg-surface-solid p-4 shadow-2xl shadow-black/60">
            <div
              role="tablist"
              aria-label={t('layout.gas.alertTypeAria')}
              className="flex gap-1 rounded-lg border border-line bg-track p-1"
            >
              {(
                [
                  { id: 'gas', labelKey: 'layout.gas.gasAlert' },
                  { id: 'price', labelKey: 'layout.gas.priceAlert' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  role="tab"
                  aria-selected={alertTab === tab.id}
                  onClick={() => setAlertTab(tab.id)}
                  className={`flex-1 rounded-md border px-2 py-1.5 text-xs font-semibold transition-colors duration-150 ${
                    alertTab === tab.id
                      ? 'border-accent/40 bg-accent/15 text-ink shadow-sm'
                      : 'border-transparent text-muted hover:text-ink'
                  }`}
                >
                  {t(tab.labelKey)}
                  {tab.id === 'gas' && gasAlert.settings.enabled && (
                    <span className="ml-1.5 inline-block h-1.5 w-1.5 rounded-full bg-accent align-middle" />
                  )}
                  {tab.id === 'price' && priceAlert.armed && (
                    <span className="ml-1.5 inline-block h-1.5 w-1.5 rounded-full bg-accent align-middle" />
                  )}
                </button>
              ))}
            </div>

            {alertTab === 'gas' ? (
              <>
            <p className="mt-3 text-sm font-bold text-ink">
              {t('layout.gas.gasAlert')}
            </p>
            <p className="mt-0.5 text-xs text-muted">
              {t('layout.gas.gasAlertDesc')}
            </p>

            <div className="mt-3 flex items-center justify-between gap-3 rounded-lg border border-line bg-bg px-3 py-2.5">
              <span className="text-sm font-medium text-ink-2">
                {t('layout.gas.notifyWhenGas')}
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
                  aria-label={t('layout.gas.gasTargetAria')}
                  className="w-16 rounded-lg border border-line bg-surface px-2 py-1 text-center font-mono text-sm tabular-nums text-ink focus:border-accent focus:outline-none"
                />
                <span className="font-mono text-xs text-muted">gwei</span>
              </span>
            </div>
            <p className="mt-1.5 text-[11px] text-faint">
              {t('layout.gas.gasRange', {
                min: GAS_ALERT_MIN,
                max: GAS_ALERT_MAX,
                current: ethGas.gasPriceGwei,
                state: t(
                  gasState === 'live'
                    ? 'layout.gas.live'
                    : 'layout.gas.cached',
                ),
              })}
            </p>

            <button
              onClick={() =>
                void gasAlert.setEnabled(!gasAlert.settings.enabled)
              }
              aria-pressed={gasAlert.settings.enabled}
              className={`mt-3 flex w-full items-center justify-between rounded-lg border px-3 py-2.5 text-sm font-semibold transition-colors duration-150 ${
                gasAlert.settings.enabled
                  ? 'border-profit/50 bg-profit/10 text-profit'
                  : 'border-line bg-bg text-ink-2 hover:border-line-strong hover:text-ink'
              }`}
            >
              <span>
                {gasAlert.settings.enabled
                  ? t('layout.gas.alertOn')
                  : t('layout.gas.alertOff')}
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
                  {t('layout.gas.gasNotifBlocked')}
                </p>
              )}
            {gasAlert.settings.enabled &&
              gasAlert.permission === 'unsupported' && (
                <p className="mt-2 rounded-lg border border-line bg-bg px-3 py-2 text-xs text-muted">
                  {t('layout.gas.gasNotifUnsupported')}
                </p>
              )}
            <p className="mt-2 text-[11px] leading-relaxed text-faint">
              {t('layout.gas.gasFootnote')}
            </p>
              </>
            ) : (
              <>
                <p className="mt-3 text-sm font-bold text-ink">
                  {t('layout.gas.priceAlert')}
                </p>
                <p className="mt-0.5 text-xs text-muted">
                  {t('layout.gas.priceAlertDesc')}
                </p>

                <div
                  className="mt-3 flex flex-wrap gap-1.5"
                  role="group"
                  aria-label={t('layout.gas.priceTokenAria')}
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
                          ? 'border-accent/60 bg-accent/15 text-ink'
                          : 'border-line bg-bg text-muted hover:border-line-strong hover:text-ink'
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
                        { id: 'above', labelKey: 'layout.gas.above' },
                        { id: 'below', labelKey: 'layout.gas.below' },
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
                        className={`border px-2 py-1 text-xs font-semibold transition-colors duration-150 ${
                          priceAlert.settings.condition === c.id
                            ? 'border-accent/40 bg-accent/15 text-ink shadow-sm'
                            : 'border-transparent text-muted hover:text-ink'
                        }`}
                      >
                        {t(c.labelKey)}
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
                      placeholder={t('layout.gas.targetPlaceholder')}
                      aria-label={t('layout.gas.priceTargetAria', {
                        currency: baseCurrency,
                      })}
                      className="w-24 rounded-lg border border-line bg-surface px-2 py-1 text-right font-mono text-sm tabular-nums text-ink focus:border-accent focus:outline-none"
                    />
                    <span className="font-mono text-xs text-muted">
                      {baseCurrency}
                    </span>
                  </span>
                </div>
                <p className="mt-1.5 text-[11px] text-faint">
                  {prices?.[priceAlert.settings.token] !== undefined
                    ? t('layout.gas.currentPrice', {
                        token: priceAlert.settings.token,
                        price: formatMoney(
                          prices[priceAlert.settings.token],
                        ),
                      })
                    : t('layout.gas.waitingPrice', {
                        token: priceAlert.settings.token,
                      })}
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
                      : 'border-line bg-bg text-ink-2 hover:border-line-strong hover:text-ink'
                  }`}
                >
                  <span>
                    {priceAlert.triggered
                      ? t('layout.gas.triggeredPaused')
                      : priceAlert.settings.enabled
                        ? t('layout.gas.alertOn')
                        : t('layout.gas.enableAlert')}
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
                    {t('layout.gas.priceTriggeredNote')}
                  </p>
                )}
                {priceAlert.settings.enabled &&
                  priceAlert.permission === 'denied' && (
                    <p className="mt-2 rounded-lg border border-loss/40 bg-loss/10 px-3 py-2 text-xs text-loss">
                      {t('layout.gas.priceNotifBlocked')}
                    </p>
                  )}
                {priceAlert.settings.enabled &&
                  priceAlert.permission === 'unsupported' && (
                    <p className="mt-2 rounded-lg border border-line bg-bg px-3 py-2 text-xs text-muted">
                      {t('layout.gas.priceNotifUnsupported')}
                    </p>
                  )}
                <p className="mt-2 text-[11px] leading-relaxed text-faint">
                  {t('layout.gas.priceFootnote')}
                </p>
              </>
            )}
          </div>
        </>
      )}
    </div>
  );
}
