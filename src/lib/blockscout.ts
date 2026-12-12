import {
  fetchChainNftsCore,
  fetchChainTxsCore,
  fetchWalletActivityCore,
  fetchWalletNftsCore,
  mergeActivityResults,
  mergeNftResults,
  type ChainFetchError,
  type HistoryDeps,
  type SerializedActivityResult,
  type SerializedNftResult,
  type WalletRef,
} from '../../api/_lib/historyCore.js';
import { fetchApiActivity, fetchApiNfts, reviveTx } from './apiClient';
import type { ChainId, LiveNft, LiveTx } from '../types';

export type { ChainFetchError, WalletRef };
export {
  HISTORY_CHAINS,
  blockscoutHost,
  classifyTxKind,
} from '../../api/_lib/historyCore.js';

/**
 * Live on-chain history — Activity Log + NFT Hub data.
 *
 * Two routes to the same data, one shared core
 * (api/_lib/historyCore.js) so classification, token-leg
 * enrichment, caps, and honest error states are identical:
 *
 * 1. Vercel serverless routes (/api/activity, /api/nfts) —
 *    CDN-cached; Alchemy-backed token legs/NFTs when the
 *    deployment has ALCHEMY_API_KEY, Blockscout otherwise.
 * 2. Direct Blockscout from the browser — the fallback when
 *    /api does not exist (GitHub Pages) or every upstream
 *    failed server-side. Also retried per-chain when the
 *    server could not reach a chain (base/arbitrum/polygon
 *    Blockscout instances Cloudflare-block datacenter IPs;
 *    the visitor's browser may get through).
 *
 * Rate-limit manners on the direct path: one request per chain
 * per address set, a 60s in-memory cache, in-flight dedupe,
 * no polling loops.
 */

export interface ActivityResult {
  txs: LiveTx[];
  /** Per-chain failures (blocked/down) — shown honestly, never hidden. */
  errors: ChainFetchError[];
  /** Chains with no free public history API at all (BSC today). */
  unavailable: ChainId[];
  /**
   * Chains whose transactions loaded but whose token amounts
   * could not be fully enriched; affected rows are marked
   * `tokenDataMissing` and the view notes it honestly.
   */
  enrichmentIncomplete: ChainId[];
}

export interface NftResult {
  nfts: LiveNft[];
  /** Total fetched before the render cap (for the "showing X of Y" note). */
  totalFetched: number;
  errors: ChainFetchError[];
  unavailable: ChainId[];
}

/* --------------------- direct Blockscout fetch --------------------- */

const CACHE_TTL_MS = 60_000;
const cache = new Map<string, { at: number; value: unknown }>();
const inflight = new Map<string, Promise<unknown>>();

async function cachedJson(url: string): Promise<unknown> {
  const hit = cache.get(url);
  if (hit && Date.now() - hit.at < CACHE_TTL_MS) return hit.value;
  const pending = inflight.get(url);
  if (pending) return pending;
  const request = (async () => {
    let lastError: Error = new Error('Blockscout unreachable');
    // Public instances (Ethereum especially) go through stretches
    // of HTTP 500s lasting tens of seconds; three attempts with
    // growing backoff ride out most of them. 4xx never retries.
    const backoffMs = [0, 1500, 4000];
    for (let attempt = 0; attempt < backoffMs.length; attempt++) {
      if (backoffMs[attempt] > 0) {
        await new Promise((r) => setTimeout(r, backoffMs[attempt]));
      }
      try {
        const res = await fetch(url, {
          headers: { accept: 'application/json' },
          signal: AbortSignal.timeout(20_000),
        });
        if (res.ok) {
          const json: unknown = await res.json();
          cache.set(url, { at: Date.now(), value: json });
          return json;
        }
        lastError = new Error(`Blockscout HTTP ${res.status}`);
        // 4xx (incl. Cloudflare 403) will not heal on retry.
        if (res.status < 500) break;
      } catch (e) {
        lastError = e instanceof Error ? e : lastError;
      }
    }
    throw lastError;
  })();
  inflight.set(url, request);
  try {
    return await request;
  } finally {
    inflight.delete(url);
  }
}

const directDeps: HistoryDeps = { fetchJson: cachedJson };

function reviveActivity(serialized: SerializedActivityResult): ActivityResult {
  return {
    txs: serialized.txs.map((t) => reviveTx(t)),
    errors: serialized.errors,
    unavailable: serialized.unavailable,
    enrichmentIncomplete: serialized.enrichmentIncomplete,
  };
}

/** Latest transactions for one wallet on one chain, direct. */
export async function fetchChainTxs(
  chain: ChainId,
  wallet: WalletRef,
): Promise<{ txs: LiveTx[]; enrichmentComplete: boolean }> {
  const result = await fetchChainTxsCore(chain, wallet, directDeps);
  return {
    txs: result.txs.map((t) => reviveTx(t)),
    enrichmentComplete: result.enrichmentComplete,
  };
}

/** NFTs owned by one wallet on one chain, direct. */
export async function fetchChainNfts(
  chain: ChainId,
  wallet: WalletRef,
): Promise<LiveNft[]> {
  return fetchChainNftsCore(chain, wallet, directDeps);
}

/* ------------------------- activity (merged) ----------------------- */
/** LiveTx (bigint) -> serialized shape for the core merge. */
function serializeActivity(r: ActivityResult): SerializedActivityResult {
  return {
    txs: r.txs.map((t) => ({
      ...t,
      valueWei: t.valueWei.toString(),
      tokenTransfers: t.tokenTransfers.map((leg) => ({
        ...leg,
        amountRaw: leg.amountRaw.toString(),
      })),
      approval: t.approval
        ? {
            ...t.approval,
            amountRaw:
              t.approval.amountRaw === null
                ? null
                : t.approval.amountRaw.toString(),
          }
        : null,
    })),
    errors: r.errors,
    unavailable: r.unavailable,
    enrichmentIncomplete: r.enrichmentIncomplete,
  };
}


/**
 * One wallet's activity: /api first, direct Blockscout when the
 * route is unavailable, plus a direct retry for any chain the
 * server could not reach (datacenter-IP blocks) so the Vercel
 * deployment never shows less than the browser could fetch.
 */
async function fetchOneWalletActivity(
  wallet: WalletRef,
): Promise<ActivityResult> {
  let apiResult: ActivityResult;
  try {
    apiResult = await fetchApiActivity(wallet);
  } catch {
    return reviveActivity(
      await fetchWalletActivityCore([wallet], directDeps),
    );
  }
  if (apiResult.errors.length === 0) return apiResult;

  const retries = await Promise.allSettled(
    apiResult.errors.map((e) => fetchChainTxs(e.chain, wallet)),
  );
  const recovered: ActivityResult[] = [];
  const remainingErrors: ChainFetchError[] = [];
  retries.forEach((result, i) => {
    const chain = apiResult.errors[i].chain;
    if (result.status === 'fulfilled') {
      recovered.push({
        txs: result.value.txs,
        errors: [],
        unavailable: [],
        enrichmentIncomplete: result.value.enrichmentComplete
          ? []
          : [chain],
      });
    } else {
      remainingErrors.push(apiResult.errors[i]);
    }
  });
  if (recovered.length === 0) return apiResult;
  // Merge in serialized space (the core merge dedupes/sorts/caps),
  // then revive once.
  const merged = mergeActivityResults([
    serializeActivity({ ...apiResult, errors: remainingErrors }),
    ...recovered.map(serializeActivity),
  ]);
  return reviveActivity(merged);
}

/**
 * Merged live activity across wallets, newest first, capped at
 * 50. One wallet/chain failing never blanks the others.
 */
export async function fetchWalletActivity(
  wallets: readonly WalletRef[],
): Promise<ActivityResult> {
  const perWallet = await Promise.all(
    wallets.map((w) => fetchOneWalletActivity(w)),
  );
  if (perWallet.length === 1) return perWallet[0];
  return reviveActivity(mergeActivityResults(perWallet.map(serializeActivity)));
}

/* ---------------------------- NFTs (merged) ------------------------ */

async function fetchOneWalletNfts(
  wallet: WalletRef,
  isAggregated: boolean,
): Promise<NftResult> {
  let apiResult: NftResult;
  try {
    apiResult = await fetchApiNfts(wallet, isAggregated);
  } catch {
    return fetchWalletNftsCore([wallet], isAggregated, directDeps);
  }
  if (apiResult.errors.length === 0) return apiResult;

  const retries = await Promise.allSettled(
    apiResult.errors.map((e) => fetchChainNfts(e.chain, wallet)),
  );
  const recovered: SerializedNftResult[] = [];
  const remainingErrors: ChainFetchError[] = [];
  retries.forEach((result, i) => {
    if (result.status === 'fulfilled') {
      recovered.push({
        nfts: result.value.map((n) =>
          isAggregated
            ? { ...n, walletAddress: wallet.address, walletLabel: wallet.label }
            : n,
        ),
        totalFetched: result.value.length,
        errors: [],
        unavailable: [],
      });
    } else {
      remainingErrors.push(apiResult.errors[i]);
    }
  });
  if (recovered.length === 0) return apiResult;
  return mergeNftResults([
    { ...apiResult, errors: remainingErrors },
    ...recovered,
  ]);
}

/**
 * Merged live NFTs across wallets. Render-capped so a whale
 * wallet cannot hang the page; the true fetched count is
 * reported alongside.
 */
export async function fetchWalletNfts(
  wallets: readonly WalletRef[],
  isAggregated: boolean,
): Promise<NftResult> {
  const perWallet = await Promise.all(
    wallets.map((w) => fetchOneWalletNfts(w, isAggregated)),
  );
  if (perWallet.length === 1) return perWallet[0];
  return mergeNftResults(perWallet);
}
