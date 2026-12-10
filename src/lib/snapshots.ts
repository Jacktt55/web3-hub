/**
 * USD-canonical portfolio snapshots — persisted in localStorage.
 *
 * Net Worth is always stored in USD, never in the display currency,
 * so FX rate fluctuations can never distort historical PnL: a
 * snapshot taken while the display is EUR still compares cleanly
 * against today's USD Net Worth. Rendering converts the stored USD
 * value into the currently active display currency on the fly.
 *
 * No imports on purpose: headless-testable with
 * `node --experimental-strip-types` (localStorage calls are guarded
 * by a `typeof window` check).
 */

export const SNAPSHOTS_STORAGE_KEY = 'trashgod_vault_snapshots_v1';
export const MAX_SNAPSHOTS = 30;

export interface SnapshotTopHolding {
  symbol: string;
  /** USD value at snapshot time (canonical). */
  valueUsd: number;
}

export interface PortfolioSnapshot {
  id: string;
  /** ISO-8601 timestamp of the save. */
  savedAt: string;
  /** "All Tracked Wallets · 3 wallets" or the single wallet label. */
  scopeLabel: string;
  /** Canonical Net Worth in USD. */
  netWorthUsd: number;
  assetCount: number;
  topHoldings: SnapshotTopHolding[];
}

function isSnapshot(v: unknown): v is PortfolioSnapshot {
  if (typeof v !== 'object' || v === null) return false;
  const s = v as Record<string, unknown>;
  return (
    typeof s.id === 'string' &&
    typeof s.savedAt === 'string' &&
    typeof s.scopeLabel === 'string' &&
    typeof s.netWorthUsd === 'number' &&
    Number.isFinite(s.netWorthUsd) &&
    typeof s.assetCount === 'number' &&
    Array.isArray(s.topHoldings)
  );
}

export function loadSnapshots(): PortfolioSnapshot[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(SNAPSHOTS_STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isSnapshot).slice(0, MAX_SNAPSHOTS);
  } catch {
    return [];
  }
}

function persist(list: PortfolioSnapshot[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      SNAPSHOTS_STORAGE_KEY,
      JSON.stringify(list),
    );
  } catch {
    // Storage full / private mode — snapshots just don't persist.
  }
}

/**
 * Save a snapshot (newest first). Capped at 30 — the oldest is
 * dropped first when full. Returns the new list.
 */
export function saveSnapshot(
  snap: Omit<PortfolioSnapshot, 'id'>,
): PortfolioSnapshot[] {
  const entry: PortfolioSnapshot = {
    ...snap,
    id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
  };
  const next = [entry, ...loadSnapshots()].slice(0, MAX_SNAPSHOTS);
  persist(next);
  return next;
}

/** Delete one snapshot by id. Returns the new list. */
export function deleteSnapshot(id: string): PortfolioSnapshot[] {
  const next = loadSnapshots().filter((s) => s.id !== id);
  persist(next);
  return next;
}
