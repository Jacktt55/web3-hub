import { useCallback, useState, type FormEvent } from 'react';
import { resolveAddressInput } from '../lib/ens';
import {
  isPresetActive,
  type NotableWalletPreset,
  type PresetEntryRef,
} from '../lib/notableWallets';
import {
  shouldClearQuickInspectStatus,
  type QuickInspectResult,
} from '../lib/quickInspect';
import type { Address } from '../types';

export interface QuickInspectProps {
  /**
   * Adds/selects the resolved address in the watchlist and loads its
   * portfolio. `presetLabel` names a notable-wallet preset and is
   * stored as the label only for a newly added entry — an existing
   * entry keeps the user's own label. Returns inline feedback;
   * nothing is saved on failure.
   */
  onInspect: (
    address: Address,
    ensName: string | null,
    presetLabel?: string,
  ) => QuickInspectResult;
  /** True in "All Tracked Wallets" combined view. */
  isAggregated: boolean;
  /** Addresses currently on screen (the active wallet set). */
  activeAddresses: readonly string[];
  /** Saved watchlist entries, for ENS preset active-matching. */
  watchlistEntries: readonly PresetEntryRef[];
}

/**
 * Shared quick-inspect state: the header search bar and the
 * Notable Wallets preset strip (atop Overview) drive the exact
 * same validation + ENS resolution handler, so resolving state,
 * inline feedback, and preset highlighting stay in sync wherever
 * the submit came from.
 */
export function useQuickInspect({
  onInspect,
  isAggregated,
  activeAddresses,
  watchlistEntries,
}: QuickInspectProps) {
  const [input, setInput] = useState('');
  /** 'form' or a preset id while that submit is resolving. */
  const [resolvingKey, setResolvingKey] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  /** Bumped on every status set, so the toast re-arms its timer. */
  const [statusNonce, setStatusNonce] = useState(0);
  /** Wallet the green status refers to; cleared on scope switch. */
  const [inspectedAddress, setInspectedAddress] = useState<string | null>(
    null,
  );
  /** ENS preset addresses resolved this session, for pill highlight. */
  const [resolvedPresets, setResolvedPresets] = useState<
    Record<string, string>
  >({});

  const resolving = resolvingKey !== null;

  // Switching to "All Tracked Wallets" or another wallet must not
  // leave a stale single-wallet status on screen. Derived at
  // render: the selection change caused by the submit itself
  // keeps it (the inspected address is then the active one).
  const visibleSuccess = shouldClearQuickInspectStatus(
    inspectedAddress,
    isAggregated,
    activeAddresses,
  )
    ? ''
    : success;

  async function inspectValue(
    value: string,
    key: string,
    preset?: NotableWalletPreset,
  ): Promise<void> {
    if (resolving || value.trim() === '') return;
    setResolvingKey(key);
    setError('');
    setSuccess('');
    const resolved = await resolveAddressInput(value);
    if (!resolved.ok) {
      setResolvingKey(null);
      setError(resolved.error);
      setStatusNonce((n) => n + 1);
      return;
    }
    if (preset?.ensName) {
      setResolvedPresets((prev) => ({
        ...prev,
        [preset.id]: resolved.address,
      }));
    }
    const result = onInspect(
      resolved.address,
      resolved.ensName,
      preset && !preset.ensName ? preset.label : undefined,
    );
    setResolvingKey(null);
    if (!result.ok) {
      setError(result.error);
      setStatusNonce((n) => n + 1);
      return;
    }
    setSuccess(result.message);
    setStatusNonce((n) => n + 1);
    setInspectedAddress(resolved.address);
    if (!preset) setInput('');
  }

  function handleSubmit(e: FormEvent): Promise<void> {
    e.preventDefault();
    return inspectValue(input, 'form');
  }

  function handleInputChange(value: string): void {
    setInput(value);
    if (error) setError('');
    if (success) setSuccess('');
  }

  function isActive(preset: NotableWalletPreset): boolean {
    return isPresetActive(
      preset,
      isAggregated,
      activeAddresses,
      watchlistEntries,
      resolvedPresets,
    );
  }

  const dismissStatus = useCallback((): void => {
    setError('');
    setSuccess('');
  }, []);

  return {
    input,
    resolving,
    resolvingKey,
    error,
    visibleSuccess,
    statusNonce,
    dismissStatus,
    handleSubmit,
    handleInputChange,
    inspectPreset: (preset: NotableWalletPreset) =>
      void inspectValue(preset.input, preset.id, preset),
    isActive,
  };
}

export type QuickInspectState = ReturnType<typeof useQuickInspect>;

