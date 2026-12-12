import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import {
  convertUsd,
  formatMoney,
  type BaseCurrency,
  type FxRates,
} from './format';
import type { GasAlertPermission } from './gasAlert';
import { translateStored } from '../i18n/translations';

/**
 * Local browser price threshold alert — 100% client-side, sibling of
 * the gas alert (see gasAlert.ts). The user picks a token, a
 * condition (Above >= / Below <=) and a target price; the target is
 * stored USD-canonical (the live price map is USD) and converted to
 * the display currency only at the input/display edge. Evaluated
 * against the app's existing DefiLlama price state on every refresh
 * cycle — no extra price fetching.
 *
 * Edge-trigger semantics: fires exactly once when the live price
 * crosses the target while armed, then pauses (`triggeredAt` set and
 * persisted, so a reload never refires). Re-arm by toggling the
 * alert off→on or by editing token / condition / target.
 */

export const PRICE_ALERT_TOKENS = ['ETH', 'BTC', 'BNB', 'SOL', 'ARB'] as const;
export type PriceAlertToken = (typeof PRICE_ALERT_TOKENS)[number];
export type PriceAlertCondition = 'above' | 'below';

const SETTINGS_KEY = 'trashgod_vault_price_alert_v1';

export interface PriceAlertSettings {
  enabled: boolean;
  token: PriceAlertToken;
  condition: PriceAlertCondition;
  /** Target price, USD-canonical. */
  targetUsd: number;
  /** Epoch ms of the last firing; null while armed / never fired. */
  triggeredAt: number | null;
}

export const PRICE_ALERT_DEFAULTS: PriceAlertSettings = {
  enabled: false,
  token: 'ETH',
  condition: 'above',
  targetUsd: 0,
  triggeredAt: null,
};

function isToken(v: unknown): v is PriceAlertToken {
  return (
    typeof v === 'string' &&
    (PRICE_ALERT_TOKENS as readonly string[]).includes(v)
  );
}

/** Parse + validate persisted settings; anything malformed → defaults. */
export function parsePriceAlertSettings(raw: string | null): PriceAlertSettings {
  if (!raw) return { ...PRICE_ALERT_DEFAULTS };
  try {
    const parsed = JSON.parse(raw) as Partial<PriceAlertSettings>;
    const target = Number(parsed.targetUsd);
    const triggered = Number(parsed.triggeredAt);
    return {
      enabled: parsed.enabled === true,
      token: isToken(parsed.token) ? parsed.token : PRICE_ALERT_DEFAULTS.token,
      condition: parsed.condition === 'below' ? 'below' : 'above',
      targetUsd: Number.isFinite(target) && target > 0 ? target : 0,
      triggeredAt:
        parsed.triggeredAt !== null &&
        Number.isFinite(triggered) &&
        triggered > 0
          ? triggered
          : null,
    };
  } catch {
    return { ...PRICE_ALERT_DEFAULTS };
  }
}

export function loadPriceAlertSettings(): PriceAlertSettings {
  try {
    return parsePriceAlertSettings(window.localStorage.getItem(SETTINGS_KEY));
  } catch {
    return { ...PRICE_ALERT_DEFAULTS };
  }
}

function savePriceAlertSettings(settings: PriceAlertSettings): void {
  try {
    window.localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Storage unavailable — alert simply won't persist.
  }
}

/** True when `priceUsd` satisfies the alert condition vs the target. */
export function isPriceCrossed(
  priceUsd: number,
  condition: PriceAlertCondition,
  targetUsd: number,
): boolean {
  if (!Number.isFinite(priceUsd) || priceUsd <= 0) return false;
  if (!Number.isFinite(targetUsd) || targetUsd <= 0) return false;
  return condition === 'above'
    ? priceUsd >= targetUsd
    : priceUsd <= targetUsd;
}

/**
 * Pure firing decision for one evaluation tick. Fires only while
 * enabled, not yet triggered, and the price has crossed — so a
 * triggered (paused) alert never refires, including after reload.
 */
export function shouldFirePriceAlert(
  settings: PriceAlertSettings,
  priceUsd: number | null | undefined,
): boolean {
  if (!settings.enabled || settings.triggeredAt !== null) return false;
  if (priceUsd === null || priceUsd === undefined) return false;
  return isPriceCrossed(priceUsd, settings.condition, settings.targetUsd);
}

/** Display-currency input value → USD-canonical target. */
export function targetDisplayToUsd(
  valueDisplay: number,
  currency: BaseCurrency,
  rates: FxRates,
): number {
  if (!Number.isFinite(valueDisplay) || valueDisplay <= 0) return 0;
  if (currency === 'USD') return valueDisplay;
  const rate = rates[currency];
  if (!Number.isFinite(rate) || rate <= 0) return valueDisplay;
  return valueDisplay / rate;
}

/** USD-canonical target → display-currency input value. */
export function targetUsdToDisplay(
  targetUsd: number,
  currency: BaseCurrency,
  rates: FxRates,
): number {
  return convertUsd(targetUsd, currency, rates);
}

function currentPermission(): GasAlertPermission {
  if (typeof Notification === 'undefined') return 'unsupported';
  return Notification.permission as GasAlertPermission;
}

/**
 * Module-level settings store shared by both GasPill mounts (header
 * + mobile row): one source of truth, persisted on every write, so
 * the two instances can never disagree or double-fire.
 */
let settingsCache: PriceAlertSettings | null = null;
const settingsListeners = new Set<() => void>();

function getSettingsSnapshot(): PriceAlertSettings {
  if (settingsCache === null) settingsCache = loadPriceAlertSettings();
  return settingsCache;
}

function writeSettings(next: PriceAlertSettings): void {
  settingsCache = next;
  savePriceAlertSettings(next);
  for (const listener of settingsListeners) listener();
}

function subscribeSettings(listener: () => void): () => void {
  settingsListeners.add(listener);
  return () => settingsListeners.delete(listener);
}

/**
 * Watches the live price map (fed from the app's existing DefiLlama
 * refresh cycle) and fires toast + browser Notification once when
 * the chosen token crosses the target. Safe to mount twice (gas
 * pill renders in header + mobile row): before firing, the
 * persisted settings are re-read and `triggeredAt` is written
 * synchronously, so two instances can never fire the same alert.
 */
export function usePriceAlert(
  prices: Record<string, number> | null,
  onTrigger?: (message: string) => void,
): {
  settings: PriceAlertSettings;
  setEnabled: (on: boolean) => Promise<void>;
  setToken: (token: PriceAlertToken) => void;
  setCondition: (condition: PriceAlertCondition) => void;
  setTargetUsd: (targetUsd: number) => void;
  permission: GasAlertPermission;
  /** Enabled and not yet triggered — waiting for a crossing. */
  armed: boolean;
  /** Enabled but already fired — paused until re-armed. */
  triggered: boolean;
} {
  const settings = useSyncExternalStore(
    subscribeSettings,
    getSettingsSnapshot,
  );
  const [permission, setPermission] =
    useState<GasAlertPermission>(currentPermission);
  const onTriggerRef = useRef(onTrigger);
  useEffect(() => {
    onTriggerRef.current = onTrigger;
  }, [onTrigger]);

  const setSettings = useCallback(
    (update: (s: PriceAlertSettings) => PriceAlertSettings): void => {
      writeSettings(update(getSettingsSnapshot()));
    },
    [],
  );

  const setEnabled = useCallback(async (on: boolean): Promise<void> => {
    if (on && typeof Notification !== 'undefined') {
      if (Notification.permission === 'default') {
        try {
          const p = await Notification.requestPermission();
          setPermission(p as GasAlertPermission);
        } catch {
          // Permission prompt failed — toggle still saves; popover
          // explains notifications are blocked, toast still fires.
        }
      } else {
        setPermission(Notification.permission as GasAlertPermission);
      }
    }
    // Toggling off→on re-arms a triggered alert.
    setSettings((s) => ({
      ...s,
      enabled: on,
      triggeredAt: on ? null : s.triggeredAt,
    }));
  }, [setSettings]);

  // Editing any parameter re-arms a triggered alert.
  const setToken = useCallback((token: PriceAlertToken): void => {
    setSettings((s) => ({ ...s, token, triggeredAt: null }));
  }, [setSettings]);
  const setCondition = useCallback(
    (condition: PriceAlertCondition): void => {
      setSettings((s) => ({ ...s, condition, triggeredAt: null }));
    },
    [setSettings],
  );
  const setTargetUsd = useCallback((targetUsd: number): void => {
    if (!Number.isFinite(targetUsd) || targetUsd < 0) return;
    setSettings((s) => ({ ...s, targetUsd, triggeredAt: null }));
  }, [setSettings]);

  const price = prices?.[settings.token];

  useEffect(() => {
    if (!shouldFirePriceAlert(settings, price)) return;
    // Shared store: the first instance to run this writes
    // triggeredAt synchronously; the second instance then sees a
    // triggered alert and stays silent. No double-fire.
    const current = getSettingsSnapshot();
    if (!shouldFirePriceAlert(current, price)) return;
    const fired: PriceAlertSettings = {
      ...current,
      triggeredAt: Date.now(),
    };
    writeSettings(fired);

    const direction = fired.condition === 'above' ? '≥' : '≤';
    const message = translateStored('lib.priceAlert.body', {
      token: fired.token,
      price: formatMoney(price as number),
      direction,
      target: formatMoney(fired.targetUsd),
    });
    onTriggerRef.current?.(message);
    if (
      typeof Notification !== 'undefined' &&
      Notification.permission === 'granted'
    ) {
      try {
        new Notification(translateStored('lib.priceAlert.title'), { body: message });
      } catch {
        // Notification construction failed (e.g. insecure context).
      }
    }
  }, [price, settings]);

  return {
    settings,
    setEnabled,
    setToken,
    setCondition,
    setTargetUsd,
    permission,
    armed: settings.enabled && settings.triggeredAt === null,
    triggered: settings.enabled && settings.triggeredAt !== null,
  };
}
