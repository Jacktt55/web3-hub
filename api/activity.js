/**
 * GET /api/activity?address=0x...
 *
 * Normalized live Activity Log for one wallet, newest first.
 * Blockscout's transaction list supplies the rows (method names,
 * decoded input, status — the classification source). When
 * ALCHEMY_API_KEY is configured, Alchemy getAssetTransfers
 * supplies the token legs + approval metadata (fast, no
 * Cloudflare bot wall); without a key the route falls back
 * cleanly to Blockscout enrichment with a 6s timeout.
 *
 * Response: the serialized ActivityResult shape from
 * api/_lib/historyCore.js (bigint amounts as decimal strings),
 * with honest per-chain errors and the BSC-unavailable note.
 * When every chain fails upstream the route answers 502
 * no-store so the browser falls back to direct Blockscout
 * (its IP may pass where a datacenter IP cannot) and the CDN
 * never caches an outage.
 */
import {
  ALCHEMY_NETWORKS,
  fetchAlchemyLegs,
  fetchAlchemyTokenInfo,
  fetchWalletActivityCore,
} from './_lib/historyCore.js';
import {
  fetchJsonUpstream,
  isValidAddress,
  postJsonUpstream,
  queryParam,
  rejectNonGet,
  sendJson,
  NO_STORE,
} from './_lib/http.js';

export default async function handler(req, res) {
  if (rejectNonGet(req, res)) return;
  const address = queryParam(req, 'address');
  if (!isValidAddress(address)) {
    sendJson(
      res,
      400,
      { error: 'Invalid address — expected 0x followed by 40 hex characters.' },
      NO_STORE,
    );
    return;
  }

  const apiKey = process.env.ALCHEMY_API_KEY;
  const deps = {
    // Blockscout enrichment calls: 6s timeout (spec).
    fetchJson: (url) =>
      fetchJsonUpstream(url, { timeoutMs: 6000, label: 'Blockscout', attempts: 2 }),
    // Primary list call: measured 8.7-18.6s live on eth
    // Blockscout for active addresses (2026-12-12), so a 6s
    // budget would 502 most requests. 15s/attempt, retry only
    // on fast 5xx; CDN caching absorbs the cost afterwards.
    fetchJsonPrimary: (url) =>
      fetchJsonUpstream(url, {
        timeoutMs: 15000,
        label: 'Blockscout',
        attempts: 2,
      }),
  };
  if (apiKey) {
    // Alchemy calls: 7s timeout (spec). The key lives only in the
    // upstream URL — never in responses, errors, or logs.
    const alchemyRpc = (network, body) =>
      postJsonUpstream(`https://${network}.g.alchemy.com/v2/${apiKey}`, body, {
        timeoutMs: 7000,
        label: 'Alchemy',
      });
    deps.fetchLegs = (chain, wallet, oldestTxIso) =>
      fetchAlchemyLegs(chain, wallet, oldestTxIso, alchemyRpc);
    deps.fetchTokenInfo = async (chain, contract) => {
      const info = await fetchAlchemyTokenInfo(chain, contract, alchemyRpc);
      if (info.symbol !== null || !ALCHEMY_NETWORKS[chain]) return info;
      // Alchemy had no metadata — Blockscout may still know it.
      const host = {
        ethereum: 'eth.blockscout.com',
        base: 'base.blockscout.com',
        arbitrum: 'arbitrum.blockscout.com',
        polygon: 'polygon.blockscout.com',
      }[chain];
      if (!host) return info;
      try {
        const json = await deps.fetchJson(
          `https://${host}/api/v2/tokens/${contract}`,
        );
        const decimals = Number(json?.decimals);
        return {
          symbol: typeof json?.symbol === 'string' ? json.symbol : null,
          decimals:
            Number.isInteger(decimals) && decimals >= 0 && decimals <= 36
              ? decimals
              : null,
        };
      } catch {
        return info;
      }
    };
  }

  const result = await fetchWalletActivityCore(
    [{ address, label: '' }],
    deps,
  );
  const chainsAttempted = 4; // ethereum, base, arbitrum, polygon
  if (result.txs.length === 0 && result.errors.length >= chainsAttempted) {
    sendJson(
      res,
      502,
      { error: 'All history upstreams failed', errors: result.errors },
      NO_STORE,
    );
    return;
  }
  sendJson(res, 200, { ...result, source: apiKey ? 'alchemy+blockscout' : 'blockscout' });
}
