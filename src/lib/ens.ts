import { isAddress } from 'viem';
import { normalize } from 'viem/ens';
import { getEthereumClient } from './viemClients';
import type { Address } from '../types';
import { translateStored } from '../i18n/translations';

/**
 * ENS name resolution (Ethereum mainnet) for address entry points.
 * A visitor may type `vitalik.eth` anywhere an address is accepted;
 * the name is normalized (ENSIP-15, so casing/unicode is handled)
 * and resolved through viem's getEnsAddress on the app's public
 * mainnet client (custom-RPC aware, fallback transports). Plain
 * 0x input never touches the network. Nothing is saved on failure:
 * invalid names, unregistered names, and RPC outages each produce
 * a distinct, honest error.
 */

/** True when the input looks like an ENS name (contains a dot, not 0x). */
export function isEnsName(input: string): boolean {
  const t = input.trim();
  return t.length > 3 && !t.startsWith('0x') && t.includes('.');
}

export type ResolveInputResult =
  | { ok: true; address: Address; ensName: string | null }
  | { ok: false; error: string };

/** name (normalized) → resolved address, so re-typing is instant. */
const cache = new Map<string, Address>();

/**
 * Resolve user input to an address: 0x passes through unchanged,
 * ENS names resolve on mainnet. `ensName` is the normalized name
 * when the input was a name, else null.
 */
export async function resolveAddressInput(
  input: string,
): Promise<ResolveInputResult> {
  const trimmed = input.trim();
  if (isAddress(trimmed)) {
    return { ok: true, address: trimmed as Address, ensName: null };
  }
  if (!isEnsName(trimmed)) {
    return {
      ok: false,
      error:
        'Invalid address — enter 0x followed by 40 hex characters, or an ENS name like vitalik.eth.',
    };
  }
  let name: string;
  try {
    name = normalize(trimmed);
  } catch {
    return { ok: false, error: translateStored('lib.ens.invalid', { name: trimmed }) };
  }
  const cached = cache.get(name);
  if (cached) return { ok: true, address: cached, ensName: name };
  let address: Address | null;
  try {
    address = await getEthereumClient().getEnsAddress({ name });
  } catch {
    return {
      ok: false,
      error: translateStored('lib.ens.rpcDown', { name }),
    };
  }
  if (!address) {
    return {
      ok: false,
      error: translateStored('lib.ens.unresolved', { name }),
    };
  }
  cache.set(name, address);
  return { ok: true, address, ensName: name };
}
