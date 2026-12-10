import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { isAddress as viemIsAddress } from 'viem';
import { shortenAddress } from './format';
import type { Address } from '../types';

/**
 * Multi-wallet watchlist — persisted in localStorage under a dedicated
 * key. Visitors save any number of public EVM addresses with a custom
 * label ("Main Vault", "Airdrop Burner", "Whale Watch") and switch
 * between them — or aggregate all of them — from the header switcher.
 * Nothing here is a personal wallet of the app owner: every entry is
 * typed in by the visitor, and only public on-chain data is read.
 */

export const WATCHLIST_STORAGE_KEY = 'trashgod_vault_watchlist_v1';

/** Hard cap so one visitor cannot queue an unbounded RPC storm. */
export const MAX_WATCHLIST_ENTRIES = 10;

export interface WatchlistEntry {
  id: string;
  address: Address;
  label: string;
  /** Unix epoch ms when the entry was added. */
  addedAt: number;
}

export type WatchlistSelection =
  | { kind: 'connected' }
  | { kind: 'all' }
  | { kind: 'entry'; entryId: string };

export interface ResolvedWallet {
  address: Address;
  label: string;
  source: 'connected' | 'manual' | 'entry';
}

interface PersistedWatchlist {
  entries: WatchlistEntry[];
  selection: WatchlistSelection;
}

const EMPTY: PersistedWatchlist = { entries: [], selection: { kind: 'connected' } };

function loadPersisted(): PersistedWatchlist {
  if (typeof window === 'undefined') return EMPTY;
  try {
    const raw = window.localStorage.getItem(WATCHLIST_STORAGE_KEY);
    if (!raw) return EMPTY;
    const parsed = JSON.parse(raw) as Partial<PersistedWatchlist>;
    const entries = Array.isArray(parsed.entries)
      ? parsed.entries.filter(
          (e): e is WatchlistEntry =>
            typeof e === 'object' &&
            e !== null &&
            typeof e.id === 'string' &&
            typeof e.address === 'string' &&
            viemIsAddress(e.address) &&
            typeof e.label === 'string',
        )
      : [];
    const selection = parsed.selection;
    const validSelection: WatchlistSelection =
      selection !== null &&
      typeof selection === 'object' &&
      (selection.kind === 'connected' ||
        selection.kind === 'all' ||
        (selection.kind === 'entry' &&
          typeof selection.entryId === 'string' &&
          entries.some((e) => e.id === selection.entryId)))
        ? selection
        : { kind: 'connected' };
    return { entries, selection: validSelection };
  } catch {
    return EMPTY;
  }
}

function newId(): string {
  if (
    typeof crypto !== 'undefined' &&
    typeof crypto.randomUUID === 'function'
  ) {
    return crypto.randomUUID();
  }
  return `wl-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e9).toString(36)}`;
}

export type AddEntryResult =
  | { ok: true; entry: WatchlistEntry }
  | { ok: false; error: string };

/**
 * Resolve the selection to the concrete wallet list the app reads.
 * - 'connected': the wagmi wallet when connected, else the manual
 *   address, else nothing.
 * - 'entry': that watchlist entry (falls back to connected/manual
 *   when the entry was deleted).
 * - 'all': connected wallet + manual address + every watchlist entry,
 *   deduplicated by lowercase address.
 */
export function resolveActiveWallets(
  selection: WatchlistSelection,
  opts: {
    connectedAddress: Address | null;
    manualAddress: Address | null;
    entries: readonly WatchlistEntry[];
  },
): ResolvedWallet[] {
  const { connectedAddress, manualAddress, entries } = opts;
  if (selection.kind === 'entry') {
    const entry = entries.find((e) => e.id === selection.entryId);
    if (entry) {
      return [{ address: entry.address, label: entry.label, source: 'entry' }];
    }
    // Entry deleted since selection was saved — fall through.
  }
  if (selection.kind === 'all') {
    const out: ResolvedWallet[] = [];
    const seen = new Set<string>();
    const push = (w: ResolvedWallet): void => {
      const key = w.address.toLowerCase();
      if (seen.has(key)) return;
      seen.add(key);
      out.push(w);
    };
    if (connectedAddress) {
      push({
        address: connectedAddress,
        label: 'Connected Wallet',
        source: 'connected',
      });
    }
    if (manualAddress) {
      push({
        address: manualAddress,
        label: 'Manual Wallet',
        source: 'manual',
      });
    }
    for (const e of entries) {
      push({ address: e.address, label: e.label, source: 'entry' });
    }
    if (out.length > 0) return out;
    // 'all' with no wallets at all — fall through to connected.
  }
  if (connectedAddress) {
    return [
      {
        address: connectedAddress,
        label: 'Connected Wallet',
        source: 'connected',
      },
    ];
  }
  if (manualAddress) {
    return [
      { address: manualAddress, label: 'Manual Wallet', source: 'manual' },
    ];
  }
  return [];
}

export interface UseWatchlist {
  entries: WatchlistEntry[];
  selection: WatchlistSelection;
  addEntry: (address: string, label: string) => AddEntryResult;
  removeEntry: (id: string) => void;
  renameEntry: (id: string, label: string) => void;
  select: (selection: WatchlistSelection) => void;
  /** Custom label for an address, or null when it is not watched. */
  labelFor: (address: string) => string | null;
}

export function useWatchlist(): UseWatchlist {
  const [state, setState] = useState<PersistedWatchlist>(loadPersisted);
  /** Ref mirror so addEntry can validate against current state without
   * putting side effects inside a state updater. Synced in an effect
   * (never written during render) so it is always current when an
   * event handler runs. */
  const stateRef = useRef(state);
  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  useEffect(() => {
    try {
      window.localStorage.setItem(
        WATCHLIST_STORAGE_KEY,
        JSON.stringify(state),
      );
    } catch {
      // Storage full / private mode — watchlist just doesn't persist.
    }
  }, [state]);

  const addEntry = useCallback(
    (address: string, label: string): AddEntryResult => {
      const trimmed = address.trim();
      if (!viemIsAddress(trimmed)) {
        return {
          ok: false,
          error: 'Invalid address — must be 0x followed by 40 hex characters.',
        };
      }
      const normalized = trimmed as Address;
      const prev = stateRef.current;
      if (
        prev.entries.some(
          (e) => e.address.toLowerCase() === normalized.toLowerCase(),
        )
      ) {
        return { ok: false, error: 'This address is already in the watchlist.' };
      }
      if (prev.entries.length >= MAX_WATCHLIST_ENTRIES) {
        return {
          ok: false,
          error: `Watchlist is full — max ${MAX_WATCHLIST_ENTRIES} addresses.`,
        };
      }
      const cleanLabel =
        label.trim() === ''
          ? shortenAddress(normalized, 6)
          : label.trim().slice(0, 40);
      const entry: WatchlistEntry = {
        id: newId(),
        address: normalized,
        label: cleanLabel,
        addedAt: Date.now(),
      };
      setState((p) => ({ ...p, entries: [...p.entries, entry] }));
      return { ok: true, entry };
    },
    [],
  );

  const removeEntry = useCallback((id: string) => {
    setState((prev) => ({
      entries: prev.entries.filter((e) => e.id !== id),
      selection:
        prev.selection.kind === 'entry' && prev.selection.entryId === id
          ? { kind: 'connected' }
          : prev.selection,
    }));
  }, []);

  const renameEntry = useCallback((id: string, label: string) => {
    const clean = label.trim().slice(0, 40);
    if (clean === '') return;
    setState((prev) => ({
      ...prev,
      entries: prev.entries.map((e) =>
        e.id === id ? { ...e, label: clean } : e,
      ),
    }));
  }, []);

  const select = useCallback((selection: WatchlistSelection) => {
    setState((prev) => ({ ...prev, selection }));
  }, []);

  const labelFor = useCallback(
    (address: string): string | null => {
      const found = state.entries.find(
        (e) => e.address.toLowerCase() === address.toLowerCase(),
      );
      return found ? found.label : null;
    },
    [state.entries],
  );

  return useMemo(
    () => ({
      entries: state.entries,
      selection: state.selection,
      addEntry,
      removeEntry,
      renameEntry,
      select,
      labelFor,
    }),
    [state, addEntry, removeEntry, renameEntry, select, labelFor],
  );
}
