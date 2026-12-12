import { useSyncExternalStore } from 'react';

/**
 * Address Book / Safe Contract Labels — 100% client-side,
 * localStorage-backed. The user names any contract/spender address
 * they meet (Activity counterparty, allowance spender, scanned
 * contract) and tags it Safe / Trusted / Watch / Risky; the label
 * then renders as a colored badge wherever that address appears.
 *
 * Module-level shared store (same pattern as priceAlert.ts): one
 * source of truth, persisted on every write, so Activity,
 * Allowances, Contract Scan and Settings all update instantly
 * when a label is saved or deleted anywhere.
 */

export const ADDRESS_LABEL_STATUSES = [
  'Safe',
  'Trusted',
  'Watch',
  'Risky',
] as const;
export type AddressLabelStatus = (typeof ADDRESS_LABEL_STATUSES)[number];

export interface AddressLabel {
  label: string;
  status: AddressLabelStatus;
}

/** Keyed by lowercase 0x address. */
export type AddressLabelMap = Record<string, AddressLabel>;

const STORAGE_KEY = 'trashvault_address_labels_v1';
export const ADDRESS_LABEL_MAX_LENGTH = 32;

/**
 * Badge color per status, mapped to the shared Badge variants:
 * Safe green, Trusted blue (distinct from Safe — vouched-for
 * protocol vs personally verified), Watch amber, Risky red.
 */
export const ADDRESS_LABEL_BADGE_VARIANT: Record<
  AddressLabelStatus,
  'green' | 'blue' | 'amber' | 'red'
> = {
  Safe: 'green',
  Trusted: 'blue',
  Watch: 'amber',
  Risky: 'red',
};

const ADDRESS_RE = /^0x[0-9a-fA-F]{40}$/;

/** Lowercase storage key for a valid EVM address, else null. */
export function normalizeAddressKey(address: string): string | null {
  const trimmed = address.trim();
  return ADDRESS_RE.test(trimmed) ? trimmed.toLowerCase() : null;
}

function isStatus(v: unknown): v is AddressLabelStatus {
  return (
    typeof v === 'string' &&
    (ADDRESS_LABEL_STATUSES as readonly string[]).includes(v)
  );
}

/** Trim + length-cap a label; empty after trim → null (invalid). */
export function sanitizeAddressLabel(label: string): string | null {
  const clean = label.trim().slice(0, ADDRESS_LABEL_MAX_LENGTH).trim();
  return clean === '' ? null : clean;
}

/**
 * Parse + validate persisted labels. Bad entries (non-address key,
 * empty/non-string label, unknown status) are dropped; keys are
 * normalized to lowercase so checksummed duplicates collapse.
 */
export function parseAddressLabels(raw: string | null): AddressLabelMap {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (parsed === null || typeof parsed !== 'object') return {};
    const out: AddressLabelMap = {};
    for (const [key, value] of Object.entries(
      parsed as Record<string, unknown>,
    )) {
      const normalized = normalizeAddressKey(key);
      if (normalized === null) continue;
      if (value === null || typeof value !== 'object') continue;
      const { label, status } = value as Partial<AddressLabel>;
      if (typeof label !== 'string' || !isStatus(status)) continue;
      const clean = sanitizeAddressLabel(label);
      if (clean === null) continue;
      out[normalized] = { label: clean, status };
    }
    return out;
  } catch {
    return {};
  }
}

export function loadAddressLabels(): AddressLabelMap {
  try {
    if (typeof window === 'undefined') return {};
    return parseAddressLabels(window.localStorage.getItem(STORAGE_KEY));
  } catch {
    return {};
  }
}

function persistAddressLabels(map: AddressLabelMap): void {
  try {
    if (typeof window === 'undefined') return;
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Storage unavailable — labels simply won't persist.
  }
}

/** Pure upsert: returns a new map, or the same map if invalid. */
export function upsertAddressLabel(
  map: AddressLabelMap,
  address: string,
  label: string,
  status: AddressLabelStatus,
): AddressLabelMap {
  const key = normalizeAddressKey(address);
  const clean = sanitizeAddressLabel(label);
  if (key === null || clean === null || !isStatus(status)) return map;
  return { ...map, [key]: { label: clean, status } };
}

/** Pure delete: returns a new map without the address. */
export function removeAddressLabel(
  map: AddressLabelMap,
  address: string,
): AddressLabelMap {
  const key = normalizeAddressKey(address);
  if (key === null || !(key in map)) return map;
  const next = { ...map };
  delete next[key];
  return next;
}

let labelsCache: AddressLabelMap | null = null;
const labelsListeners = new Set<() => void>();

function getLabelsSnapshot(): AddressLabelMap {
  if (labelsCache === null) labelsCache = loadAddressLabels();
  return labelsCache;
}

function writeLabels(next: AddressLabelMap): void {
  labelsCache = next;
  persistAddressLabels(next);
  for (const listener of labelsListeners) listener();
}

function subscribeLabels(listener: () => void): () => void {
  labelsListeners.add(listener);
  return () => labelsListeners.delete(listener);
}

/** Saved label for an address (any casing), or null. */
export function getAddressLabel(address: string): AddressLabel | null {
  const key = normalizeAddressKey(address);
  if (key === null) return null;
  return getLabelsSnapshot()[key] ?? null;
}

/** Save/update a label. False when address or label is invalid. */
export function saveAddressLabel(
  address: string,
  label: string,
  status: AddressLabelStatus,
): boolean {
  const next = upsertAddressLabel(getLabelsSnapshot(), address, label, status);
  if (next === getLabelsSnapshot()) return false;
  writeLabels(next);
  return true;
}

/** Delete a label. False when there was nothing to delete. */
export function deleteAddressLabel(address: string): boolean {
  const next = removeAddressLabel(getLabelsSnapshot(), address);
  if (next === getLabelsSnapshot()) return false;
  writeLabels(next);
  return true;
}

/** Reactive view of the whole address book. */
export function useAddressLabels(): AddressLabelMap {
  return useSyncExternalStore(subscribeLabels, getLabelsSnapshot);
}

/** Reactive saved label for one address, or null. */
export function useAddressLabel(address: string): AddressLabel | null {
  const map = useAddressLabels();
  const key = normalizeAddressKey(address);
  return key === null ? null : (map[key] ?? null);
}
