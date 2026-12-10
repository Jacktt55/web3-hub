import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * Local browser gas threshold alert — 100% client-side.
 * The user sets a target gas price (gwei); when the live ETH gas
 * polling loop reports a price at or below the target, a browser
 * Notification fires (at most once per 30 minutes per threshold
 * crossing) and the gas pill pulses. Settings + cooldown persist in
 * localStorage.
 */

export const GAS_ALERT_COOLDOWN_MS = 30 * 60 * 1000;
export const GAS_ALERT_DEFAULT_THRESHOLD = 12;
export const GAS_ALERT_MIN = 1;
export const GAS_ALERT_MAX = 500;

const SETTINGS_KEY = 'web3hub-gas-alert';
const LAST_NOTIFIED_KEY = 'web3hub-gas-alert-last';

export interface GasAlertSettings {
  enabled: boolean;
  thresholdGwei: number;
}

export type GasAlertPermission =
  | 'default'
  | 'granted'
  | 'denied'
  | 'unsupported';

export function loadGasAlertSettings(): GasAlertSettings {
  try {
    const raw = window.localStorage.getItem(SETTINGS_KEY);
    if (!raw) {
      return { enabled: false, thresholdGwei: GAS_ALERT_DEFAULT_THRESHOLD };
    }
    const parsed = JSON.parse(raw) as Partial<GasAlertSettings>;
    const threshold = Number(parsed.thresholdGwei);
    return {
      enabled: parsed.enabled === true,
      thresholdGwei:
        Number.isFinite(threshold) &&
        threshold >= GAS_ALERT_MIN &&
        threshold <= GAS_ALERT_MAX
          ? Math.round(threshold)
          : GAS_ALERT_DEFAULT_THRESHOLD,
    };
  } catch {
    return { enabled: false, thresholdGwei: GAS_ALERT_DEFAULT_THRESHOLD };
  }
}

function saveGasAlertSettings(settings: GasAlertSettings): void {
  try {
    window.localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Storage unavailable — alert simply won't persist.
  }
}

function loadLastNotifiedAt(): number {
  const raw = window.localStorage.getItem(LAST_NOTIFIED_KEY);
  const n = raw === null ? 0 : Number.parseInt(raw, 10);
  return Number.isFinite(n) ? n : 0;
}

function saveLastNotifiedAt(ts: number): void {
  try {
    window.localStorage.setItem(LAST_NOTIFIED_KEY, String(ts));
  } catch {
    // ignore
  }
}

function currentPermission(): GasAlertPermission {
  if (typeof Notification === 'undefined') return 'unsupported';
  return Notification.permission as GasAlertPermission;
}

/**
 * Watches the live ETH gas price (fed from the app's RPC polling
 * loop) and fires a browser notification when it drops at or below
 * the user's threshold. Returns the settings + actions for the gas
 * pill popover, plus `alertActive` for the pill pulse indicator.
 */
export function useGasAlert(
  ethGwei: number | null,
  gasLive: boolean,
): {
  settings: GasAlertSettings;
  setEnabled: (on: boolean) => Promise<void>;
  setThreshold: (gwei: number) => void;
  permission: GasAlertPermission;
  alertActive: boolean;
} {
  const [settings, setSettings] =
    useState<GasAlertSettings>(loadGasAlertSettings);
  const [permission, setPermission] =
    useState<GasAlertPermission>(currentPermission);
  const [alertActive, setAlertActive] = useState(false);
  const lastNotifiedRef = useRef<number>(loadLastNotifiedAt());
  // Tracks whether we are currently below the threshold, so a
  // notification only fires on a fresh crossing + cooldown expiry.
  const wasBelowRef = useRef(false);

  useEffect(() => {
    saveGasAlertSettings(settings);
  }, [settings]);

  const setEnabled = useCallback(async (on: boolean): Promise<void> => {
    if (on && typeof Notification !== 'undefined') {
      if (Notification.permission === 'default') {
        try {
          const p = await Notification.requestPermission();
          setPermission(p as GasAlertPermission);
        } catch {
          // Permission prompt failed — the toggle still saves; the
          // popover explains that notifications are blocked.
        }
      } else {
        setPermission(Notification.permission as GasAlertPermission);
      }
    }
    setSettings((s) => ({ ...s, enabled: on }));
  }, []);

  const setThreshold = useCallback((gwei: number): void => {
    const clamped = Math.min(
      GAS_ALERT_MAX,
      Math.max(GAS_ALERT_MIN, Math.round(gwei)),
    );
    setSettings((s) => ({ ...s, thresholdGwei: clamped }));
  }, []);

  useEffect(() => {
    if (!settings.enabled || ethGwei === null) {
      setAlertActive(false);
      wasBelowRef.current = false;
      return;
    }
    const below = ethGwei <= settings.thresholdGwei;
    setAlertActive(below);
    if (!below) {
      wasBelowRef.current = false;
      return;
    }
    if (typeof Notification === 'undefined') return;
    if (Notification.permission !== 'granted') return;
    const now = Date.now();
    const cooledDown = now - lastNotifiedRef.current >= GAS_ALERT_COOLDOWN_MS;
    // Fire on the first crossing after being above, or after the
    // 30-minute cooldown has expired while still below.
    if (!wasBelowRef.current || cooledDown) {
      try {
        new Notification('TrashGod Vault — Gas Alert', {
          body: `ETH gas is now ${ethGwei} gwei — at or below your ${settings.thresholdGwei} gwei target.`,
        });
        lastNotifiedRef.current = now;
        saveLastNotifiedAt(now);
      } catch {
        // Notification construction failed (e.g. insecure context).
      }
    }
    wasBelowRef.current = true;
  }, [ethGwei, gasLive, settings.enabled, settings.thresholdGwei]);

  return { settings, setEnabled, setThreshold, permission, alertActive };
}
