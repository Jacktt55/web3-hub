/**
 * Quick-inspect submit planning — pure decision logic for the
 * Overview quick-inspect bar. Given the current watchlist entries
 * and a resolved address, decide whether to select the existing
 * entry, add a new one, or refuse honestly (watchlist full).
 * Duplicate detection runs before the cap check, so re-inspecting
 * an already-saved address still works when the watchlist is full.
 */

import { translateStored } from '../i18n/translations';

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
      error: translateStored('lib.quickInspect.full', { max: maxEntries }),
    };
  }
  return { kind: 'add' };
}

export type QuickInspectResult =
  | { ok: true; message: string }
  | { ok: false; error: string };

/**
 * The green success status names one inspected wallet. It must
 * not linger after the visitor switches scope — to "All Tracked
 * Wallets" or to a different wallet — where it would describe a
 * wallet that is no longer (only) on screen. It survives the
 * selection change the quick-inspect submit itself causes,
 * because the inspected address is then the active one.
 */
export function shouldClearQuickInspectStatus(
  inspectedAddress: string | null,
  isAggregated: boolean,
  activeAddresses: readonly string[],
): boolean {
  if (inspectedAddress === null) return false;
  if (isAggregated) return true;
  return !activeAddresses.some(
    (a) => a.toLowerCase() === inspectedAddress.toLowerCase(),
  );
}
