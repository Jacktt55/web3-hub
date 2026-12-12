/**
 * GET /api/nfts?address=0x...
 *
 * Normalized live NFTs for one wallet across Ethereum, Base,
 * Arbitrum, and Polygon. With ALCHEMY_API_KEY set, Alchemy NFT
 * v3 getNFTsForOwner is the source; without a key the route
 * falls back cleanly to Blockscout with a 6s timeout. BSC has
 * no free public NFT API here and stays honestly `unavailable`.
 *
 * Response: the serialized NftResult shape from
 * api/_lib/historyCore.js. All-chains-failed answers 502
 * no-store so the browser falls back to direct Blockscout and
 * the CDN never caches an outage. A genuinely empty wallet is
 * a 200 with an empty list — never confused with failure.
 */
import {
  fetchAlchemyNfts,
  fetchWalletNftsCore,
} from './_lib/historyCore.js';
import {
  fetchJsonUpstream,
  isValidAddress,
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
    // The key lives only in the upstream URL — never in
    // responses, errors, or logs.
    const alchemyGet = (network, pathAndQuery) =>
      fetchJsonUpstream(
        `https://${network}.g.alchemy.com/nft/v3/${apiKey}/${pathAndQuery}`,
        { timeoutMs: 7000, label: 'Alchemy' },
      );
    deps.fetchChainNfts = (chain, wallet) =>
      fetchAlchemyNfts(chain, wallet, alchemyGet);
  }

  const result = await fetchWalletNftsCore(
    [{ address, label: '' }],
    false,
    deps,
  );
  const chainsAttempted = 4; // ethereum, base, arbitrum, polygon
  if (result.errors.length >= chainsAttempted) {
    sendJson(
      res,
      502,
      { error: 'All NFT upstreams failed', errors: result.errors },
      NO_STORE,
    );
    return;
  }
  sendJson(res, 200, { ...result, source: apiKey ? 'alchemy' : 'blockscout' });
}
