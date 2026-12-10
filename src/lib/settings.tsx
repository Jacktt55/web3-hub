import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  FALLBACK_FX_RATES,
  formatMoney as formatMoneyPure,
  formatMoneyCompact as formatMoneyCompactPure,
  type BaseCurrency,
  type FxRates,
} from './format';
import { setCustomEthereumRpc, testRpcUrl, type RpcTestFailureKind } from './rpc';
import { setCustomEthereumRpcClient } from './viemClients';

/**
 * Centralized preferences — ONE localStorage namespace for every
 * user-facing setting (currency, dust threshold, refresh interval,
 * custom RPC). Other persisted app state keeps its own keys and is
 * never touched by the settings reset:
 * - trashgod_vault_watchlist_v1 (watchlist — kept on reset)
 * - web3hub-privacy-mode (privacy — kept on reset)
 * - web3hub-gas-alert (gas alert — kept on reset)
 * - web3hub-cache-* (live-data caches — kept on reset)
 */

export const SETTINGS_STORAGE_KEY = 'trashgod_vault_settings_v1';
/** Free, keyless FX endpoint (exchangerate-api v4). */
const FX_ENDPOINT = 'https://api.exchangerate-api.com/v4/latest/USD';
const FX_MAX_AGE_MS = 60 * 60 * 1000;
const FX_TIMEOUT_MS = 8000;

/** Dust filter: 0 = Off, otherwise hide rows below $N (USD value). */
export type DustThreshold = 0 | 1 | 10 | 50;
/** Background polling cadence in seconds; 0 = Manual only. */
export type RefreshIntervalSec = 15 | 30 | 60 | 0;

export interface Settings {
  baseCurrency: BaseCurrency;
  dustThreshold: DustThreshold;
  refreshInterval: RefreshIntervalSec;
  /** User-supplied Ethereum RPC URL, or null for the defaults. */
  customRpcUrl: string | null;
}

export const DEFAULT_SETTINGS: Settings = {
  baseCurrency: 'USD',
  dustThreshold: 0,
  refreshInterval: 30,
  customRpcUrl: null,
};

export type FxSource = 'live' | 'fallback';
/** 'unverified' = applied without a successful probe (see below). */
export type RpcStatus = 'default' | 'testing' | 'ok' | 'unverified' | 'error';

export interface ApplyRpcResult {
  ok: boolean;
  chainId?: number;
  error?: string;
  kind?: RpcTestFailureKind;
  /**
   * True when the probe failed in a way that leaves the endpoint
   * possibly usable (network/CORS block, timeout, HTTP 5xx): the
   * drawer may offer an "Apply anyway" path. False for failures
   * that prove the URL is wrong (invalid URL, bad JSON-RPC payload,
   * wrong chain) — applying those can never help.
   */
  canApplyAnyway?: boolean;
}

interface PersistedSettings extends Partial<Settings> {
  fxRates?: Partial<FxRates>;
  fxUpdatedAt?: number;
}

function isDustThreshold(v: unknown): v is DustThreshold {
  return v === 0 || v === 1 || v === 10 || v === 50;
}

function isRefreshInterval(v: unknown): v is RefreshIntervalSec {
  return v === 15 || v === 30 || v === 60 || v === 0;
}

function loadPersisted(): {
  settings: Settings;
  fxRates: FxRates;
  fxUpdatedAt: number | null;
} {
  if (typeof window === 'undefined') {
    return {
      settings: DEFAULT_SETTINGS,
      fxRates: FALLBACK_FX_RATES,
      fxUpdatedAt: null,
    };
  }
  try {
    const raw = window.localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) {
      return {
        settings: DEFAULT_SETTINGS,
        fxRates: FALLBACK_FX_RATES,
        fxUpdatedAt: null,
      };
    }
    const parsed = JSON.parse(raw) as PersistedSettings;
    const fxRates: FxRates = {
      EUR:
        typeof parsed.fxRates?.EUR === 'number' && parsed.fxRates.EUR > 0
          ? parsed.fxRates.EUR
          : FALLBACK_FX_RATES.EUR,
      IDR:
        typeof parsed.fxRates?.IDR === 'number' && parsed.fxRates.IDR > 0
          ? parsed.fxRates.IDR
          : FALLBACK_FX_RATES.IDR,
    };
    return {
      settings: {
        baseCurrency:
          parsed.baseCurrency === 'EUR' || parsed.baseCurrency === 'IDR'
            ? parsed.baseCurrency
            : 'USD',
        dustThreshold: isDustThreshold(parsed.dustThreshold)
          ? parsed.dustThreshold
          : DEFAULT_SETTINGS.dustThreshold,
        refreshInterval: isRefreshInterval(parsed.refreshInterval)
          ? parsed.refreshInterval
          : DEFAULT_SETTINGS.refreshInterval,
        customRpcUrl:
          typeof parsed.customRpcUrl === 'string' &&
          parsed.customRpcUrl.trim() !== ''
            ? parsed.customRpcUrl.trim()
            : null,
      },
      fxRates,
      fxUpdatedAt:
        typeof parsed.fxUpdatedAt === 'number' ? parsed.fxUpdatedAt : null,
    };
  } catch {
    return {
      settings: DEFAULT_SETTINGS,
      fxRates: FALLBACK_FX_RATES,
      fxUpdatedAt: null,
    };
  }
}

interface SettingsContextValue {
  settings: Settings;
  setBaseCurrency: (c: BaseCurrency) => void;
  setDustThreshold: (t: DustThreshold) => void;
  setRefreshInterval: (s: RefreshIntervalSec) => void;
  /**
   * Validate + probe a custom RPC URL and apply it when reachable.
   * Returns the probe result; a failed probe leaves the previous
   * setting untouched and surfaces the error (status 'error').
   * Pass null to reset to the default public endpoints.
   */
  applyCustomRpc: (url: string | null) => Promise<ApplyRpcResult>;
  /**
   * Apply a URL WITHOUT probing it, marked status 'unverified'.
   * Only offered after a probe failed in a way that leaves the
   * endpoint possibly usable (network/CORS block, timeout, HTTP
   * 5xx). Safe by construction: both RPC layers try the custom
   * endpoint first and fall back to the public endpoints on any
   * read failure, so an unreachable custom URL can never blank
   * the app — it just costs one failed attempt per read.
   */
  applyCustomRpcUnverified: (url: string) => void;
  /**
   * Clear a dangling RPC error. Only clears when no custom URL is
   * stored — a stored endpoint's error state is real and stays
   * until the endpoint is fixed or reset.
   */
  clearRpcError: () => void;
  /** Restore all preferences to defaults (settings key only). */
  resetSettings: () => void;
  /** Format a USD value in the chosen base currency. */
  formatMoney: (valueUsd: number) => string;
  /** Compact currency for TVL / large totals. */
  formatMoneyCompact: (valueUsd: number) => string;
  /** Live FX rates (per 1 USD) actually in use. */
  fxRates: FxRates;
  /** 'live' when the rates came from a successful FX fetch. */
  fxSource: FxSource;
  /** Unix epoch ms of the last successful FX fetch, null if never. */
  fxUpdatedAt: number | null;
  /** Custom-RPC connection state. */
  rpcStatus: RpcStatus;
  /** Chain ID reported by the custom endpoint (null when default). */
  rpcChainId: number | null;
  /** Last custom-RPC error, if any. */
  rpcError: string | null;
}

const SettingsContext = createContext<SettingsContextValue | null>(null);

/**
 * Settings provider — owns the single persisted settings object,
 * the live/fallback FX rates, and the custom-RPC lifecycle. Mounted
 * once in main.tsx; every consumer reads via useSettings().
 */
export function SettingsProvider({ children }: { children: ReactNode }) {
  const initial = useRef(loadPersisted());
  const [settings, setSettings] = useState<Settings>(
    initial.current.settings,
  );
  const [fxRates, setFxRates] = useState<FxRates>(initial.current.fxRates);
  const [fxUpdatedAt, setFxUpdatedAt] = useState<number | null>(
    initial.current.fxUpdatedAt,
  );
  const [fxSource, setFxSource] = useState<FxSource>(
    initial.current.fxUpdatedAt !== null ? 'live' : 'fallback',
  );
  const [rpcStatus, setRpcStatus] = useState<RpcStatus>(
    initial.current.settings.customRpcUrl ? 'testing' : 'default',
  );
  const [rpcChainId, setRpcChainId] = useState<number | null>(null);
  const [rpcError, setRpcError] = useState<string | null>(null);
  const rpcTestSeq = useRef(0);

  // Persist the whole settings object (+ FX cache) under the one key.
  useEffect(() => {
    try {
      const payload: PersistedSettings = {
        ...settings,
        fxRates,
        fxUpdatedAt: fxUpdatedAt ?? undefined,
      };
      window.localStorage.setItem(
        SETTINGS_STORAGE_KEY,
        JSON.stringify(payload),
      );
    } catch {
      // Storage full / private mode — settings just don't persist.
    }
  }, [settings, fxRates, fxUpdatedAt]);

  // Apply the custom RPC to both RPC layers whenever it changes.
  // The layers themselves fall back to the public endpoints when the
  // custom one fails, so an unreachable custom URL can never blank
  // the app — the drawer just reports the error state.
  useEffect(() => {
    setCustomEthereumRpc(settings.customRpcUrl);
    setCustomEthereumRpcClient(settings.customRpcUrl);
  }, [settings.customRpcUrl]);

  // Live FX fetch — free keyless endpoint, 8s timeout, cached for
  // an hour. Any failure keeps the fallback/static rates; the app
  // never shows NaN or crashes on FX.
  const refreshFx = useCallback(async (): Promise<void> => {
    const ctrl = new AbortController();
    const timer = window.setTimeout(() => ctrl.abort(), FX_TIMEOUT_MS);
    try {
      const res = await fetch(FX_ENDPOINT, { signal: ctrl.signal });
      if (!res.ok) return;
      const json = (await res.json()) as {
        rates?: Partial<FxRates>;
      };
      const eur = json.rates?.EUR;
      const idr = json.rates?.IDR;
      if (
        typeof eur !== 'number' ||
        eur <= 0 ||
        typeof idr !== 'number' ||
        idr <= 0
      ) {
        return;
      }
      setFxRates({ EUR: eur, IDR: idr });
      setFxUpdatedAt(Date.now());
      setFxSource('live');
    } catch {
      // Offline / blocked — keep the fallback rates.
    } finally {
      window.clearTimeout(timer);
    }
  }, []);

  // Fetch FX on mount (cheap, once) and refresh when the cache is
  // stale and a non-USD currency is in use.
  useEffect(() => {
    const stale =
      initial.current.fxUpdatedAt === null ||
      Date.now() - initial.current.fxUpdatedAt > FX_MAX_AGE_MS;
    if (stale) void refreshFx();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (settings.baseCurrency === 'USD') return;
    const stale =
      fxUpdatedAt === null || Date.now() - fxUpdatedAt > FX_MAX_AGE_MS;
    if (stale) void refreshFx();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settings.baseCurrency]);

  // Probe a stored custom RPC once on mount so the drawer can show
  // its real state (connected chain / unreachable) instead of
  // assuming the stored URL still works.
  useEffect(() => {
    const url = initial.current.settings.customRpcUrl;
    if (!url) return;
    const seq = ++rpcTestSeq.current;
    void testRpcUrl(url).then((res) => {
      if (seq !== rpcTestSeq.current) return;
      if (res.ok) {
        setRpcStatus('ok');
        setRpcChainId(res.chainId);
        setRpcError(null);
      } else {
        setRpcStatus('error');
        setRpcChainId(null);
        setRpcError(res.error);
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const setBaseCurrency = useCallback((c: BaseCurrency) => {
    setSettings((p) => ({ ...p, baseCurrency: c }));
  }, []);

  const setDustThreshold = useCallback((t: DustThreshold) => {
    setSettings((p) => ({ ...p, dustThreshold: t }));
  }, []);

  const setRefreshInterval = useCallback((s: RefreshIntervalSec) => {
    setSettings((p) => ({ ...p, refreshInterval: s }));
  }, []);

  const applyCustomRpc = useCallback(
    async (url: string | null): Promise<ApplyRpcResult> => {
      if (url === null || url.trim() === '') {
        setSettings((p) => ({ ...p, customRpcUrl: null }));
        setRpcStatus('default');
        setRpcChainId(null);
        setRpcError(null);
        return { ok: true };
      }
      const trimmed = url.trim();
      setRpcStatus('testing');
      setRpcError(null);
      const seq = ++rpcTestSeq.current;
      const res = await testRpcUrl(trimmed);
      if (seq !== rpcTestSeq.current) return { ok: false, error: 'Superseded.' };
      if (!res.ok) {
        setRpcStatus('error');
        setRpcChainId(null);
        setRpcError(res.error);
        return {
          ok: false,
          error: res.error,
          kind: res.kind,
          canApplyAnyway:
            res.kind === 'network' ||
            res.kind === 'timeout' ||
            res.kind === 'http',
        };
      }
      setSettings((p) => ({ ...p, customRpcUrl: trimmed }));
      setRpcStatus('ok');
      setRpcChainId(res.chainId);
      setRpcError(null);
      return { ok: true, chainId: res.chainId };
    },
    [],
  );

  const applyCustomRpcUnverified = useCallback((url: string) => {
    const trimmed = url.trim();
    if (trimmed === '') return;
    setSettings((p) => ({ ...p, customRpcUrl: trimmed }));
    setRpcStatus('unverified');
    setRpcChainId(null);
    setRpcError(null);
  }, []);

  const clearRpcError = useCallback(() => {
    // Only a dangling error may be cleared: with a stored URL the
    // error describes that endpoint and must stay visible.
    if (settings.customRpcUrl !== null) return;
    setRpcStatus('default');
    setRpcError(null);
  }, [settings.customRpcUrl]);

  const resetSettings = useCallback(() => {
    setSettings(DEFAULT_SETTINGS);
    setRpcStatus('default');
    setRpcChainId(null);
    setRpcError(null);
    // FX cache is not a user preference — keep the last-known rates.
  }, []);

  const formatMoney = useCallback(
    (valueUsd: number) =>
      formatMoneyPure(valueUsd, settings.baseCurrency, fxRates),
    [settings.baseCurrency, fxRates],
  );

  const formatMoneyCompact = useCallback(
    (valueUsd: number) =>
      formatMoneyCompactPure(valueUsd, settings.baseCurrency, fxRates),
    [settings.baseCurrency, fxRates],
  );

  const value = useMemo<SettingsContextValue>(
    () => ({
      settings,
      setBaseCurrency,
      setDustThreshold,
      setRefreshInterval,
      applyCustomRpc,
      resetSettings,
      applyCustomRpcUnverified,
      clearRpcError,
      formatMoney,
      formatMoneyCompact,
      fxRates,
      fxSource,
      fxUpdatedAt,
      rpcStatus,
      rpcChainId,
      rpcError,
    }),
    [
      settings,
      setBaseCurrency,
      setDustThreshold,
      setRefreshInterval,
      applyCustomRpc,
      resetSettings,
      applyCustomRpcUnverified,
      clearRpcError,
      formatMoney,
      formatMoneyCompact,
      fxRates,
      fxSource,
      fxUpdatedAt,
      rpcStatus,
      rpcChainId,
      rpcError,
    ],
  );

  return (
    <SettingsContext.Provider value={value}>
      {children}
    </SettingsContext.Provider>
  );
}

export function useSettings(): SettingsContextValue {
  const ctx = useContext(SettingsContext);
  if (!ctx) {
    throw new Error('useSettings must be used inside <SettingsProvider>');
  }
  return ctx;
}

/** Read the persisted settings without React (tests / non-UI code). */
export function readPersistedSettings(): Settings {
  return loadPersisted().settings;
}
