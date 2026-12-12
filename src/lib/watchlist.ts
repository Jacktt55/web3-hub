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
import { translateStored } from '../i18n/translations';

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
  /** ENS name this entry was added by (e.g. "vitalik.eth"), if any.
   * Optional so entries saved before ENS support still load. */
  ensName?: string;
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
  /** ENS name for display ("vitalik.eth (0xd8dA…6045)"), when known. */
  ensName?: string | null;
}

/**
 * Label precedence: the user's custom label always wins; the ENS
 * name becomes the label only when the entry was added by name with
 * no custom label (addEntry), and otherwise shows in subtitles.
 */
/** "vitalik.eth (0xd8dA…6045)" when an ENS name is known, else shortened. */
export function walletDisplayName(w: {
  address: Address;
  label: string;
  ensName?: string | null;
}): string {
  if (w.ensName && w.label === w.ensName) {
    return `${w.ensName} (${shortenAddress(w.address)})`;
  }
  return w.label;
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
    const entries: WatchlistEntry[] = Array.isArray(parsed.entries)
      ? parsed.entries
          .filter(
            (e): e is WatchlistEntry =>
              typeof e === 'object' &&
              e !== null &&
              typeof e.id === 'string' &&
              typeof e.address === 'string' &&
              viemIsAddress(e.address) &&
              typeof e.label === 'string',
          )
          .map((e) => ({
            ...e,
            ensName:
              typeof e.ensName === 'string' && e.ensName !== ''
                ? e.ensName
                : undefined,
          }))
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
  /** Saved entry for an address, if any — its custom label / ENS name
   * must win over the generic "Manual/Connected Wallet" label. */
  const entryFor = (a: Address): WatchlistEntry | undefined =>
    entries.find((e) => e.address.toLowerCase() === a.toLowerCase());
  if (selection.kind === 'entry') {
    const entry = entries.find((e) => e.id === selection.entryId);
    if (entry) {
      return [
        {
          address: entry.address,
          label: entry.label,
          source: 'entry',
          ensName: entry.ensName ?? null,
        },
      ];
    }
    // Entry deleted since selection was saved — fall through.
  }
  if (selection.kind === 'all') {
    const out: ResolvedWallet[] = [];
    const seen = new Set<string>();
    const push = (w: ResolvedWallet): void => {
      const key = w.address.toLowerCase();
      if (seen.has(key)) {
        // Same wallet reached via another source — upgrade the
        // generic label to the saved entry's label / ENS name.
        const existing = out.find(
          (x) => x.address.toLowerCase() === key,
        );
        const entry = entryFor(w.address);
        if (existing && entry && existing.source !== 'entry') {
          existing.label = entry.label;
          existing.ensName = entry.ensName ?? existing.ensName ?? null;
        }
        return;
      }
      seen.add(key);
      const entry = entryFor(w.address);
      out.push(
        entry && w.source !== 'entry'
          ? { ...w, label: entry.label, ensName: entry.ensName ?? null }
          : w,
      );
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
      push({
        address: e.address,
        label: e.label,
        source: 'entry',
        ensName: e.ensName ?? null,
      });
    }
    if (out.length > 0) return out;
    // 'all' with no wallets at all — fall through to connected.
  }
  if (connectedAddress) {
    const entry = entryFor(connectedAddress);
    return [
      {
        address: connectedAddress,
        label: entry?.label ?? 'Connected Wallet',
        source: 'connected',
        ensName: entry?.ensName ?? null,
      },
    ];
  }
  if (manualAddress) {
    const entry = entryFor(manualAddress);
    return [
      {
        address: manualAddress,
        label: entry?.label ?? 'Manual Wallet',
        source: 'manual',
        ensName: entry?.ensName ?? null,
      },
    ];
  }
  return [];
}

export interface UseWatchlist {
  entries: WatchlistEntry[];
  selection: WatchlistSelection;
  addEntry: (address: string, label: string, ensName?: string | null) => AddEntryResult;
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
    (address: string, label: string, ensName?: string | null): AddEntryResult => {
      const trimmed = address.trim();
      if (!viemIsAddress(trimmed)) {
        return {
          ok: false,
          error: translateStored('lib.watchlist.invalidAddress'),
        };
      }
      const normalized = trimmed as Address;
      const prev = stateRef.current;
      if (
        prev.entries.some(
          (e) => e.address.toLowerCase() === normalized.toLowerCase(),
        )
      ) {
        return { ok: false, error: translateStored('lib.watchlist.duplicate') };
      }
      if (prev.entries.length >= MAX_WATCHLIST_ENTRIES) {
        return {
          ok: false,
          error: translateStored('lib.watchlist.full', { max: MAX_WATCHLIST_ENTRIES }),
        };
      }
      const cleanEns =
        typeof ensName === 'string' && ensName.trim() !== ''
          ? ensName.trim().slice(0, 64)
          : undefined;
      const cleanLabel =
        label.trim() === ''
          ? (cleanEns ?? shortenAddress(normalized))
          : label.trim().slice(0, 40);
      const entry: WatchlistEntry = {
        id: newId(),
        address: normalized,
        label: cleanLabel,
        ensName: cleanEns,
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
