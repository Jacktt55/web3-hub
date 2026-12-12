/**
 * Notable public wallet presets for the Quick-Inspect bar — well-known
 * public addresses anyone can inspect read-only with one click.
 * ENS presets resolve at click time through the shared ENS flow (the
 * resolved address is never hardcoded here, so label persistence
 * stores the ensName); named-address presets carry their public
 * contract address and display name, stored as the watchlist label
 * only when the entry is newly added.
 */

export interface NotableWalletPreset {
  id: string;
  /** Pill text; also the watchlist label for named-address presets. */
  label: string;
  /** What the Quick-Inspect handler resolves: an ENS name or 0x address. */
  input: string;
  /** Set for ENS presets — matched against saved entries' ensName. */
  ensName?: string;
  /** Set for named-address presets — matched against the active wallet. */
  address?: string;
}

export const NOTABLE_WALLETS: readonly NotableWalletPreset[] = [
  {
    id: 'vitalik-eth',
    label: 'vitalik.eth',
    input: 'vitalik.eth',
    ensName: 'vitalik.eth',
  },
  {
    id: 'nick-eth',
    label: 'nick.eth',
    input: 'nick.eth',
    ensName: 'nick.eth',
  },
  {
    id: 'uniswap-treasury',
    label: 'Uniswap Treasury',
    input: '0x1a9C8182C09F50C8318d769245beA52c32BE35BC',
    address: '0x1a9C8182C09F50C8318d769245beA52c32BE35BC',
  },
  {
    id: 'aave-collector',
    label: 'Aave Collector',
    input: '0x464C71f6c2F760DdA6093dCB91C24c39e5d6e18c',
    address: '0x464C71f6c2F760DdA6093dCB91C24c39e5d6e18c',
  },
];

export interface PresetEntryRef {
  address: string;
  ensName?: string;
}

/**
 * A preset pill is highlighted only in single-wallet view when its
 * wallet is the active selection. Named-address presets match by
 * address; ENS presets match through a saved entry carrying that
 * ensName whose address is active, or through an address resolved
 * earlier this session. Aggregated ("All Tracked Wallets") view
 * highlights nothing — no single preset is "the" wallet on screen.
 */
export function isPresetActive(
  preset: NotableWalletPreset,
  isAggregated: boolean,
  activeAddresses: readonly string[],
  entries: readonly PresetEntryRef[],
  resolvedAddresses: Readonly<Record<string, string>> = {},
): boolean {
  if (isAggregated || activeAddresses.length !== 1) return false;
  const active = activeAddresses[0].toLowerCase();
  if (preset.address) {
    return preset.address.toLowerCase() === active;
  }
  const resolved = resolvedAddresses[preset.id];
  if (resolved && resolved.toLowerCase() === active) return true;
  if (!preset.ensName) return false;
  const ens = preset.ensName.toLowerCase();
  return entries.some(
    (e) =>
      e.ensName?.toLowerCase() === ens &&
      e.address.toLowerCase() === active,
  );
}
