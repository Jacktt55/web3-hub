/**
 * Quick-inspect submit planning — pure decision logic for the
 * Overview quick-inspect bar. Given the current watchlist entries
 * and a resolved address, decide whether to select the existing
 * entry, add a new one, or refuse honestly (watchlist full).
 * Duplicate detection runs before the cap check, so re-inspecting
 * an already-saved address still works when the watchlist is full.
 */

export interface QuickInspectEntryRef {
  id: string;
  address: string;
  label: string;
}

export type QuickInspectPlan =
  | { kind: 'select-existing'; entryId: string; label: string }
  | { kind: 'add' }
  | { kind: 'error'; error: string };

export function planQuickInspect(
  entries: readonly QuickInspectEntryRef[],
  address: string,
  maxEntries: number,
): QuickInspectPlan {
  const existing = entries.find(
    (e) => e.address.toLowerCase() === address.toLowerCase(),
  );
  if (existing) {
    return {
      kind: 'select-existing',
      entryId: existing.id,
      label: existing.label,
    };
  }
  if (entries.length >= maxEntries) {
    return {
      kind: 'error',
      error: `Watchlist is full — max ${maxEntries} addresses. Remove one in Settings to inspect a new address.`,
    };
  }
  return { kind: 'add' };
}

export type QuickInspectResult =
  | { ok: true; message: string }
  | { ok: false; error: string };
