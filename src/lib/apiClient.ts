import type {
  SerializedActivityResult,
  SerializedNftResult,
  SerializedTx,
  WalletRef,
} from '../../api/_lib/historyCore.js';
import type { ContractRiskResult } from '../../api/_lib/contractScanCore.js';
import type { LiveNft, LiveTx } from '../types';
import type { ActivityResult, NftResult } from './blockscout';

/**
 * Client for the Vercel serverless routes (/api/activity,
 * /api/nfts, /api/contract-scan). On the Vercel deployment these
 * answer with CDN-cached, Alchemy-backed (when configured) data;
 * on GitHub Pages they do not exist, so every call here throws
 * and callers fall back to the direct Blockscout/RPC paths —
 * Pages keeps working fully.
 *
 * Responses are cached in memory for 60s (matching the routes'
 * s-maxage). Results that are known-incomplete (enrichment
 * missing, chain errors) are NOT cached, so the Activity
 * auto-retry can actually heal them instead of re-reading the
 * same partial answer. A failed /api probe (404 on Pages, 502
 * when every upstream is down) is remembered for 60s so a
 * multi-wallet view does not fire one doomed request per wallet.
 */

const CACHE_TTL_MS = 60_000;
const API_TIMEOUT_MS = 25_000;

const cache = new Map<string, { at: number; value: unknown }>();
let apiDownUntil = 0;

async function fetchApiJson(path: string): Promise<unknown> {
  if (Date.now() < apiDownUntil) {
    throw new Error('API routes unavailable');
  }
  const hit = cache.get(path);
  if (hit && Date.now() - hit.at < CACHE_TTL_MS) return hit.value;
  let res: Response;
  try {
    res = await fetch(path, {
      headers: { accept: 'application/json' },
      signal: AbortSignal.timeout(API_TIMEOUT_MS),
    });
  } catch {
    apiDownUntil = Date.now() + CACHE_TTL_MS;
    throw new Error('API routes unavailable');
  }
  if (!res.ok) {
    // 404 = no serverless routes here (GitHub Pages); 502 = every
    // upstream failed server-side. Either way the direct path is
    // the honest next step, and probing again within the minute
    // would just repeat the failure.
    apiDownUntil = Date.now() + CACHE_TTL_MS;
    throw new Error(`API route HTTP ${res.status}`);
  }
  const json: unknown = await res.json().catch(() => null);
  if (json === null || typeof json !== 'object') {
    apiDownUntil = Date.now() + CACHE_TTL_MS;
    throw new Error('API route returned non-JSON');
  }
  return json;
}

function cacheApiJson(path: string, value: unknown): void {
  cache.set(path, { at: Date.now(), value });
}

/* --------------------------- revival ------------------------------ */

/**
 * Revive one serialized tx (bigint strings -> bigint). When a
 * wallet override is given its local label wins — labels are
 * local to this browser and the server never knows them.
 */
export function reviveTx(raw: SerializedTx, wallet?: WalletRef): LiveTx {
  return {
    ...raw,
    valueWei: BigInt(raw.valueWei),
    tokenTransfers: raw.tokenTransfers.map((t) => ({
      ...t,
      amountRaw: BigInt(t.amountRaw),
    })),
    approval: raw.approval
      ? {
          ...raw.approval,
          amountRaw:
            raw.approval.amountRaw === null
              ? null
              : BigInt(raw.approval.amountRaw),
        }
      : null,
    walletAddress: wallet?.address ?? raw.walletAddress,
    walletLabel: wallet?.label ?? raw.walletLabel,
  };
}

function isActivityShape(v: unknown): v is SerializedActivityResult {
  if (typeof v !== 'object' || v === null) return false;
  const r = v as Record<string, unknown>;
  return (
    Array.isArray(r.txs) &&
    Array.isArray(r.errors) &&
    Array.isArray(r.unavailable) &&
    Array.isArray(r.enrichmentIncomplete)
  );
}

function isNftShape(v: unknown): v is SerializedNftResult {
  if (typeof v !== 'object' || v === null) return false;
  const r = v as Record<string, unknown>;
  return (
    Array.isArray(r.nfts) &&
    typeof r.totalFetched === 'number' &&
    Array.isArray(r.errors) &&
    Array.isArray(r.unavailable)
  );
}

/**
 * Activity for one wallet via /api/activity. Throws when the
 * route is unavailable (Pages) or every upstream failed — the
 * caller then uses the direct Blockscout path. Per-chain errors
 * inside a 200 are preserved for the caller's hybrid retry.
 */
export async function fetchApiActivity(
  wallet: WalletRef,
): Promise<ActivityResult> {
  const path = `/api/activity?address=${wallet.address}`;
  const json = await fetchApiJson(path);
  if (!isActivityShape(json)) throw new Error('API activity shape invalid');
  if (json.errors.length === 0 && json.enrichmentIncomplete.length === 0) {
    cacheApiJson(path, json);
  }
  return {
    txs: json.txs.map((t) => reviveTx(t, wallet)),
    errors: json.errors,
    unavailable: json.unavailable,
    enrichmentIncomplete: json.enrichmentIncomplete,
    source:
      json.source === 'alchemy+blockscout'
        ? 'alchemy+blockscout'
        : 'blockscout',
  };
}

/** NFTs for one wallet via /api/nfts. Throws like fetchApiActivity. */
export async function fetchApiNfts(
  wallet: WalletRef,
  isAggregated: boolean,
): Promise<NftResult> {
  const path = `/api/nfts?address=${wallet.address}`;
  const json = await fetchApiJson(path);
  if (!isNftShape(json)) throw new Error('API nfts shape invalid');
  if (json.errors.length === 0) {
    cacheApiJson(path, json);
  }
  const nfts: LiveNft[] = json.nfts.map((n) =>
    isAggregated
      ? { ...n, walletAddress: wallet.address, walletLabel: wallet.label }
      : n,
  );
  return {
    nfts,
    totalFetched: json.totalFetched,
    errors: json.errors,
    unavailable: json.unavailable,
    source:
      json.source === 'alchemy' || json.source === 'alchemy+blockscout'
        ? json.source
        : 'blockscout',
  };
}

/**
 * Contract scan via /api/contract-scan. Throws when the route is
 * unavailable or the server-side base scan failed — the caller
 * falls back to the direct scan with identical semantics.
 */
export async function fetchApiContractScan(
  address: string,
  chain: string,
): Promise<ContractRiskResult> {
  const path = `/api/contract-scan?address=${address}&chain=${chain}`;
  const json = await fetchApiJson(path);
  const r = json as Partial<ContractRiskResult>;
  if (typeof r.hasCode !== 'boolean' || typeof r.verified !== 'boolean') {
    throw new Error('API contract-scan shape invalid');
  }
  cacheApiJson(path, json);
  return json as ContractRiskResult;
}
