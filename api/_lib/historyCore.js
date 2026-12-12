/**
 * Shared live-history core — the single source of truth for
 * Activity Log / NFT Hub data shaping, used by BOTH:
 *   - the Vercel serverless routes in /api (activity.js, nfts.js)
 *   - the browser bundle (src/lib/blockscout.ts), which falls back
 *     to calling Blockscout directly when /api is unavailable
 *     (GitHub Pages has no serverless functions).
 *
 * Plain JS with injected I/O so it runs unchanged in Node and the
 * browser. Everything returned here is JSON-serializable: bigint
 * amounts travel as decimal strings and the frontend revives them
 * (see src/lib/apiClient.ts). Classification, merge, caps, and
 * honest error semantics are identical on both paths by
 * construction — there is no second implementation to drift.
 *
 * Data-source design (no-regression constraint): Blockscout's
 * transaction list is the source for Activity rows because only it
 * carries method names, decoded input (approve vs revoke), and tx
 * status. Alchemy's getAssetTransfers has none of that, so when an
 * Alchemy key is configured server-side it supplies ONLY the token
 * legs merged onto those rows (replacing the flaky Blockscout
 * /token-transfers enrichment) plus approval token metadata.
 * Without a key, enrichment is the Blockscout path, unchanged.
 *
 * Chains: ethereum/base/arbitrum/polygon have public Blockscout
 * instances (base/arbitrum/polygon may Cloudflare-block datacenter
 * IPs — per-chain errors are reported honestly and the browser
 * retries those chains directly). BSC has no free public history
 * API, so it is reported `unavailable`, never faked.
 */

/** Chains with a public Blockscout instance; absent = none exists. */
export const BLOCKSCOUT_HOSTS = {
  ethereum: 'eth.blockscout.com',
  base: 'base.blockscout.com',
  arbitrum: 'arbitrum.blockscout.com',
  polygon: 'polygon.blockscout.com',
};

/** EVM chains the history views cover, in display order. */
export const HISTORY_CHAINS = [
  'ethereum',
  'bsc',
  'base',
  'arbitrum',
  'polygon',
];

export function blockscoutHost(chain) {
  return BLOCKSCOUT_HOSTS[chain] ?? null;
}

/** Alchemy network subdomains for the history chains. */
export const ALCHEMY_NETWORKS = {
  ethereum: 'eth-mainnet',
  base: 'base-mainnet',
  arbitrum: 'arb-mainnet',
  polygon: 'polygon-mainnet',
};

/* ------------------------- classification ------------------------- */

function paramValue(params, names) {
  if (!params) return undefined;
  for (const p of params) {
    if (typeof p.name === 'string' && names.includes(p.name.toLowerCase())) {
      return p.value;
    }
  }
  return undefined;
}

function isZeroAmount(v) {
  if (typeof v === 'number') return v === 0;
  if (typeof v !== 'string') return false;
  try {
    return BigInt(v) === 0n;
  } catch {
    return v === '0';
  }
}

function isFalseFlag(v) {
  return v === false || v === 'false' || v === 0 || v === '0';
}

/**
 * Classify a transaction from its explorer method name. Honest by
 * construction: only well-known method-name patterns get a
 * specific kind; revokes are read from the decoded input
 * (approve(spender, 0) / setApprovalForAll(op, false)), never
 * guessed from the method name alone.
 */
export function classifyTxKind(method, valueWei, to, decodedParams, txTypes) {
  const m = (method ?? '').toLowerCase();
  if (m === '' || m === '0x') {
    if (to === null || txTypes?.includes('contract_creation')) {
      return 'contract';
    }
    return 'transfer';
  }
  if (m.includes('revoke')) {
    return 'revoke';
  }
  if (m === 'approve') {
    const amount = paramValue(decodedParams, ['amount', 'value', '_value']);
    return isZeroAmount(amount) ? 'revoke' : 'approve';
  }
  if (m === 'setapprovalforall') {
    const approved = paramValue(decodedParams, ['approved', '_approved']);
    return isFalseFlag(approved) ? 'revoke' : 'approve';
  }
  if (
    m === 'increaseallowance' ||
    m === 'decreaseallowance' ||
    m === 'permit'
  ) {
    return 'approve';
  }
  if (m.includes('swap') || m.includes('exactinput') || m.includes('exactoutput')) {
    return 'swap';
  }
  if (m.startsWith('mint') || (m === 'claim' && valueWei === 0n)) {
    return 'mint';
  }
  if (m.startsWith('stake') || m === 'enterstaking' || m === 'exitstaking') {
    return 'stake';
  }
  if (m === 'transfer' || m === 'transferfrom' || m === 'safetransferfrom') {
    return 'transfer';
  }
  return 'contract';
}

/* --------------------------- raw helpers -------------------------- */

function asString(v) {
  return typeof v === 'string' && v !== '' ? v : null;
}

function parseBigInt(v) {
  if (typeof v === 'bigint') return v;
  if (typeof v === 'number' && Number.isFinite(v)) return BigInt(Math.trunc(v));
  if (typeof v !== 'string' || v.trim() === '') return null;
  try {
    return BigInt(v.trim());
  } catch {
    return null;
  }
}

function parseDecimals(v) {
  const n = typeof v === 'string' ? Number(v) : v;
  return typeof n === 'number' && Number.isInteger(n) && n >= 0 && n <= 36
    ? n
    : null;
}

function directionFor(from, to, walletAddress) {
  const me = walletAddress.toLowerCase();
  const fromMe = from.toLowerCase() === me;
  const toMe = to?.toLowerCase() === me;
  if (fromMe && toMe) return 'self';
  if (fromMe) return 'out';
  return 'in';
}

/* --------------------------- transactions ------------------------- */

/** Map one Blockscout tx item to the serialized LiveTx shape. */
export function mapTx(raw, chain, wallet) {
  const hash = asString(raw.hash);
  const timestampIso = asString(raw.timestamp);
  const from = asString(raw.from?.hash);
  if (!hash || !timestampIso || !from) return null;
  const to = asString(raw.to?.hash);
  const valueWei = parseBigInt(raw.value) ?? 0n;
  const method = asString(raw.method);
  const statusRaw = asString(raw.status) ?? asString(raw.result);
  const status =
    statusRaw === 'ok' || statusRaw === 'success'
      ? 'success'
      : statusRaw === 'error' || statusRaw === 'failed'
        ? 'failed'
        : 'pending';
  const decodedParams = Array.isArray(raw.decoded_input?.parameters)
    ? raw.decoded_input.parameters
    : null;
  const txTypes = Array.isArray(raw.transaction_types)
    ? raw.transaction_types.filter((t) => typeof t === 'string')
    : null;
  const kind = classifyTxKind(method, valueWei, to, decodedParams, txTypes);
  let approval = null;
  if ((kind === 'approve' || kind === 'revoke') && to) {
    const amount = parseBigInt(
      paramValue(decodedParams, ['amount', 'value', '_value']),
    );
    approval = {
      contractAddress: to,
      symbol: null,
      decimals: null,
      amountRaw: amount === null ? null : amount.toString(),
    };
  }
  return {
    hash,
    chain,
    timestampIso,
    from,
    to,
    toIsContract:
      typeof raw.to?.is_contract === 'boolean' ? raw.to.is_contract : null,
    createdContract: asString(raw.created_contract?.hash),
    direction: directionFor(from, to, wallet.address),
    kind,
    method,
    valueWei: valueWei.toString(),
    status,
    tokenSymbols: [],
    tokenTransfers: [],
    hasTokenTransfer: txTypes?.includes('token_transfer') ?? false,
    tokenDataMissing: false,
    approval,
    walletAddress: wallet.address,
    walletLabel: wallet.label,
  };
}

/** Map one Blockscout token-transfer item to a serialized leg. */
export function mapTokenTransfer(raw, wallet) {
  const hash = asString(raw.transaction_hash);
  const contractAddress = asString(raw.token?.address_hash);
  const from = asString(raw.from?.hash);
  if (!hash || !contractAddress || !from) return null;
  const to = asString(raw.to?.hash);
  const me = wallet.address.toLowerCase();
  const fromMe = from.toLowerCase() === me;
  const toMe = to?.toLowerCase() === me;
  const direction =
    fromMe && toMe ? 'self' : fromMe ? 'out' : toMe ? 'in' : 'self';
  const tokenType = asString(raw.token?.type);
  const isNft = tokenType === 'ERC-721' || tokenType === 'ERC-1155';
  const amount = parseBigInt(raw.total?.value) ?? (isNft ? 1n : 0n);
  return {
    hash: hash.toLowerCase(),
    transfer: {
      contractAddress,
      symbol: asString(raw.token?.symbol),
      name: asString(raw.token?.name),
      tokenType,
      decimals: parseDecimals(raw.total?.decimals ?? raw.token?.decimals),
      amountRaw: amount.toString(),
      tokenId: isNft
        ? (asString(raw.token_id) ?? asString(raw.total?.token_id))
        : null,
      direction,
    },
  };
}

/**
 * Default leg provider: Blockscout /token-transfers, paged (≤3)
 * until the fetched range covers the transaction page's oldest
 * timestamp. Failure returns what was gathered with
 * `complete: false` so affected rows can be marked honestly.
 */
async function fetchBlockscoutLegs(chain, wallet, oldestTxIso, fetchJson) {
  const host = blockscoutHost(chain);
  const byHash = new Map();
  if (!host) return { byHash, complete: false };
  let next = null;
  let complete = false;
  for (let page = 0; page < 3; page++) {
    let json;
    try {
      const query = next
        ? `?index=${next.index}&block_number=${next.blockNumber}`
        : '';
      json = await fetchJson(
        `https://${host}/api/v2/addresses/${wallet.address}/token-transfers${query}`,
      );
    } catch {
      return { byHash, complete: false };
    }
    const items = Array.isArray(json?.items) ? json.items : [];
    for (const raw of items) {
      const mapped = mapTokenTransfer(raw, wallet);
      if (!mapped) continue;
      const list = byHash.get(mapped.hash) ?? [];
      list.push(mapped.transfer);
      byHash.set(mapped.hash, list);
    }
    const np = json?.next_page_params;
    next =
      np && typeof np.index === 'number' && typeof np.block_number === 'number'
        ? { index: np.index, blockNumber: np.block_number }
        : null;
    if (!next) {
      complete = true;
      break;
    }
    const oldestIso =
      items.length > 0 ? asString(items[items.length - 1].timestamp) : null;
    if (oldestTxIso && oldestIso && oldestIso <= oldestTxIso) {
      complete = true;
      break;
    }
  }
  return { byHash, complete };
}

/** Default approval metadata: Blockscout /tokens/{contract}. */
async function fetchBlockscoutTokenInfo(chain, contractAddress, fetchJson) {
  const host = blockscoutHost(chain);
  if (!host) return { symbol: null, decimals: null };
  try {
    const json = await fetchJson(
      `https://${host}/api/v2/tokens/${contractAddress}`,
    );
    return {
      symbol: asString(json?.symbol),
      decimals: parseDecimals(json?.decimals),
    };
  } catch {
    return { symbol: null, decimals: null };
  }
}

/**
 * Latest transactions for one wallet on one chain (one Blockscout
 * page), enriched with token legs + approval metadata.
 *
 * deps.fetchJson(url) — required; throws on failure. Used for
 *   enrichment calls (token transfers, token metadata).
 * deps.fetchJsonPrimary(url) — optional; used for the primary
 *   transaction/NFT list, which is slower upstream and gets a
 *   longer server-side budget. Defaults to deps.fetchJson.
 * deps.fetchLegs(chain, wallet, oldestTxIso) — optional leg
 *   provider (Alchemy server-side); defaults to Blockscout.
 * deps.fetchTokenInfo(chain, contract) — optional approval
 *   metadata provider; defaults to Blockscout.
 */
export async function fetchChainTxsCore(chain, wallet, deps) {
  const host = blockscoutHost(chain);
  if (!host) throw new Error('No public Blockscout instance for this chain');
  const fetchPrimary = deps.fetchJsonPrimary ?? deps.fetchJson;
  const json = await fetchPrimary(
    `https://${host}/api/v2/addresses/${wallet.address}/transactions`,
  );
  const items = Array.isArray(json?.items) ? json.items : [];
  const txs = items
    .map((raw) => mapTx(raw, chain, wallet))
    .filter((t) => t !== null);

  const oldestTxIso = txs.length > 0 ? txs[txs.length - 1].timestampIso : null;
  const fetchLegs =
    deps.fetchLegs ??
    ((c, w, oldest) => fetchBlockscoutLegs(c, w, oldest, deps.fetchJson));
  const fetchTokenInfo =
    deps.fetchTokenInfo ??
    ((c, contract) => fetchBlockscoutTokenInfo(c, contract, deps.fetchJson));
  const approvalContracts = [
    ...new Set(
      txs
        .map((t) => t.approval?.contractAddress.toLowerCase())
        .filter((c) => typeof c === 'string'),
    ),
  ].slice(0, 12);
  // Legs and approval metadata are independent — fetch in
  // parallel so enrichment costs one round-trip, not two.
  const [legsResult, infos] = await Promise.all([
    fetchLegs(chain, wallet, oldestTxIso).catch(() => ({
      byHash: new Map(),
      complete: false,
    })),
    Promise.allSettled(
      approvalContracts.map((c) => fetchTokenInfo(chain, c)),
    ),
  ]);
  const legs = legsResult;
  for (const tx of txs) {
    tx.tokenTransfers = legs.byHash.get(tx.hash.toLowerCase()) ?? [];
    tx.tokenDataMissing =
      tx.hasTokenTransfer && tx.tokenTransfers.length === 0;
  }

  if (approvalContracts.length > 0) {
    const infoByContract = new Map();
    infos.forEach((result, i) => {
      if (result.status === 'fulfilled') {
        infoByContract.set(approvalContracts[i], result.value);
      }
    });
    for (const tx of txs) {
      if (!tx.approval) continue;
      const info = infoByContract.get(
        tx.approval.contractAddress.toLowerCase(),
      );
      if (info) {
        tx.approval.symbol = info.symbol;
        tx.approval.decimals = info.decimals;
      }
    }
  }

  for (const tx of txs) {
    const symbols = [];
    for (const t of tx.tokenTransfers) {
      if (t.symbol && !symbols.includes(t.symbol)) symbols.push(t.symbol);
    }
    if (tx.approval?.symbol && !symbols.includes(tx.approval.symbol)) {
      symbols.push(tx.approval.symbol);
    }
    tx.tokenSymbols = symbols;
  }
  return { txs, enrichmentComplete: legs.complete };
}

/**
 * Merge serialized ActivityResults (one per wallet, or partial
 * chain results): dedupe by chain+hash, newest first, cap 50,
 * union errors (first message per chain wins), unavailable, and
 * enrichment-incomplete chains.
 */
export function mergeActivityResults(results) {
  const txs = [];
  const errorByChain = new Map();
  const unavailable = new Set();
  const enrichmentIncomplete = new Set();
  for (const r of results) {
    txs.push(...r.txs);
    for (const e of r.errors) {
      if (!errorByChain.has(e.chain)) errorByChain.set(e.chain, e.message);
    }
    for (const c of r.unavailable) unavailable.add(c);
    for (const c of r.enrichmentIncomplete) enrichmentIncomplete.add(c);
  }
  const seen = new Set();
  const merged = txs
    .filter((t) => {
      const key = `${t.chain}:${t.hash.toLowerCase()}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .sort((a, b) => b.timestampIso.localeCompare(a.timestampIso))
    .slice(0, 50);
  return {
    txs: merged,
    errors: [...errorByChain.entries()].map(([chain, message]) => ({
      chain,
      message,
    })),
    unavailable: [...unavailable],
    enrichmentIncomplete: [...enrichmentIncomplete],
    // Rows always come from Blockscout; Alchemy only enriches legs.
    ...(results.some((r) => r.source?.includes('alchemy'))
      ? { source: 'alchemy+blockscout' }
      : results.some((r) => r.source)
        ? { source: 'blockscout' }
        : {}),
  };
}

/**
 * Merged live activity across wallets × chains, newest first,
 * capped at 50. One chain failing never blanks the others.
 *
 * deps.onActivityPartial, when given, is called with the
 * merged-so-far result each time a chain job settles with rows,
 * so the browser can render the first usable result instead of
 * holding a skeleton until the slowest chain (public instances
 * have multi-second 500 stretches) settles. The final return
 * value is unchanged.
 */
export async function fetchWalletActivityCore(wallets, deps) {
  const unavailable = HISTORY_CHAINS.filter(
    (c) => blockscoutHost(c) === null,
  );
  const jobs = [];
  for (const wallet of wallets) {
    for (const chain of HISTORY_CHAINS) {
      if (blockscoutHost(chain) !== null) jobs.push({ chain, wallet });
    }
  }
  const perJob = new Array(jobs.length).fill(null);
  const settled = await Promise.allSettled(
    jobs.map(async (j, i) => {
      try {
        const value = await fetchChainTxsCore(j.chain, j.wallet, deps);
        perJob[i] = {
          txs: value.txs,
          errors: [],
          unavailable: [],
          enrichmentIncomplete: value.enrichmentComplete ? [] : [j.chain],
        };
        if (deps.onActivityPartial && value.txs.length > 0) {
          const partial = mergeActivityResults(perJob.filter(Boolean));
          partial.unavailable = unavailable;
          deps.onActivityPartial(partial);
        }
        return value;
      } catch (e) {
        perJob[i] = {
          txs: [],
          errors: [
            {
              chain: j.chain,
              message: e instanceof Error ? e.message : 'Request failed',
            },
          ],
          unavailable: [],
          enrichmentIncomplete: [],
        };
        throw e;
      }
    }),
  );
  void settled;
  const merged = mergeActivityResults(perJob);
  merged.unavailable = unavailable;
  return merged;
}

/* ------------------------- Alchemy legs --------------------------- */

/** JSON-RPC body for one direction of alchemy_getAssetTransfers. */
export function alchemyTransfersRequest(address, direction) {
  const params = {
    fromBlock: '0x0',
    toBlock: 'latest',
    category: ['erc20', 'erc721', 'erc1155'],
    withMetadata: true,
    excludeZeroValue: false,
    maxCount: '0x64',
    order: 'desc',
  };
  if (direction === 'out') params.fromAddress = address;
  else params.toAddress = address;
  return { jsonrpc: '2.0', id: 1, method: 'alchemy_getAssetTransfers', params: [params] };
}

const ALCHEMY_CATEGORY_TYPES = {
  erc20: 'ERC-20',
  erc721: 'ERC-721',
  erc1155: 'ERC-1155',
};

/** Map one Alchemy asset-transfer item to a serialized leg. */
export function mapAlchemyTransfer(raw, wallet) {
  const hash = asString(raw?.hash);
  const contractAddress = asString(raw?.rawContract?.address);
  const from = asString(raw?.from);
  if (!hash || !contractAddress || !from) return null;
  const to = asString(raw?.to);
  const me = wallet.address.toLowerCase();
  const fromMe = from.toLowerCase() === me;
  const toMe = to?.toLowerCase() === me;
  const direction =
    fromMe && toMe ? 'self' : fromMe ? 'out' : toMe ? 'in' : 'self';
  const tokenType = ALCHEMY_CATEGORY_TYPES[raw?.category] ?? null;
  const isNft = tokenType === 'ERC-721' || tokenType === 'ERC-1155';
  // rawContract.value is the hex base-unit amount; decimals may be
  // a hex string ("0x12") or a number depending on category.
  const rawValue = raw?.rawContract?.value;
  let amount = null;
  if (typeof rawValue === 'string' && rawValue !== '') {
    try {
      amount = BigInt(rawValue);
    } catch {
      amount = null;
    }
  }
  if (amount === null) {
    // ERC-721 transfers carry no fungible value: one token.
    amount = isNft ? 1n : 0n;
  }
  let decimals = null;
  const rawDecimals = raw?.rawContract?.decimals;
  if (typeof rawDecimals === 'number') {
    decimals = parseDecimals(rawDecimals);
  } else if (typeof rawDecimals === 'string' && rawDecimals !== '') {
    const n = rawDecimals.startsWith('0x')
      ? Number.parseInt(rawDecimals, 16)
      : Number(rawDecimals);
    decimals = parseDecimals(n);
  }
  const tokenIdRaw = raw?.tokenId ?? raw?.erc1155Metadata?.[0]?.tokenId;
  let tokenId = null;
  if (isNft && typeof tokenIdRaw === 'string' && tokenIdRaw !== '') {
    try {
      tokenId = BigInt(tokenIdRaw).toString();
    } catch {
      tokenId = tokenIdRaw;
    }
  }
  return {
    hash: hash.toLowerCase(),
    transfer: {
      contractAddress,
      symbol: asString(raw?.asset),
      name: null,
      tokenType,
      decimals,
      amountRaw: amount.toString(),
      tokenId,
      direction,
    },
    timestampIso: asString(raw?.metadata?.blockTimestamp),
  };
}

/**
 * Alchemy leg provider. `alchemyRpc(network, body)` is injected by
 * the server route (it owns the API key + timeout); tests inject a
 * mock. Both directions are fetched in parallel; either failing
 * marks enrichment incomplete but keeps what arrived.
 */
export async function fetchAlchemyLegs(
  chain,
  wallet,
  oldestTxIso,
  alchemyRpc,
) {
  const network = ALCHEMY_NETWORKS[chain];
  const byHash = new Map();
  if (!network) return { byHash, complete: false };
  const settled = await Promise.allSettled(
    ['out', 'in'].map((direction) =>
      alchemyRpc(network, alchemyTransfersRequest(wallet.address, direction)),
    ),
  );
  let complete = true;
  for (const result of settled) {
    if (result.status !== 'fulfilled') {
      complete = false;
      continue;
    }
    const transfers = result.value?.result?.transfers;
    if (!Array.isArray(transfers)) {
      complete = false;
      continue;
    }
    let oldestLegIso = null;
    for (const raw of transfers) {
      const mapped = mapAlchemyTransfer(raw, wallet);
      if (!mapped) continue;
      if (mapped.timestampIso) oldestLegIso = mapped.timestampIso;
      const list = byHash.get(mapped.hash) ?? [];
      // The same leg can appear in both direction queries (self
      // transfers); dedupe identical legs per hash.
      const dupe = list.some(
        (l) =>
          l.contractAddress.toLowerCase() ===
            mapped.transfer.contractAddress.toLowerCase() &&
          l.amountRaw === mapped.transfer.amountRaw &&
          l.direction === mapped.transfer.direction &&
          l.tokenId === mapped.transfer.tokenId,
      );
      if (!dupe) list.push(mapped.transfer);
      byHash.set(mapped.hash, list);
    }
    // A pageKey means older legs exist; complete only if the
    // fetched range already covers the transaction page.
    if (result.value?.result?.pageKey) {
      const covered =
        oldestTxIso && oldestLegIso && oldestLegIso <= oldestTxIso;
      if (!covered) complete = false;
    }
  }
  return { byHash, complete };
}

/** Alchemy token metadata (approval symbol/decimals), or nulls. */
export async function fetchAlchemyTokenInfo(chain, contractAddress, alchemyRpc) {
  const network = ALCHEMY_NETWORKS[chain];
  if (!network) return { symbol: null, decimals: null };
  try {
    const json = await alchemyRpc(network, {
      jsonrpc: '2.0',
      id: 1,
      method: 'alchemy_getTokenMetadata',
      params: [contractAddress],
    });
    const r = json?.result;
    return {
      symbol: asString(r?.symbol),
      decimals: parseDecimals(r?.decimals),
    };
  } catch {
    return { symbol: null, decimals: null };
  }
}

/* ------------------------------- NFTs ----------------------------- */

/** Map one Blockscout NFT item to the serialized LiveNft shape. */
export function mapNft(raw, chain) {
  const tokenId = asString(raw.id);
  const contractAddress = asString(raw.token?.address_hash);
  if (!tokenId || !contractAddress) return null;
  const collection =
    asString(raw.token?.name) ?? asString(raw.token?.symbol) ?? 'Unknown Collection';
  const title = asString(raw.metadata?.name) ?? `${collection} #${tokenId}`;
  const attrs = raw.metadata?.attributes;
  const traits = Array.isArray(attrs)
    ? attrs
        .filter((a) => typeof a === 'object' && a !== null)
        .map((a) => ({
          trait: String(a.trait_type ?? 'Trait'),
          value: String(a.value ?? '—'),
        }))
        .slice(0, 12)
    : [];
  return {
    id: `${chain}:${contractAddress.toLowerCase()}:${tokenId}`,
    title,
    collection,
    chain,
    contractAddress,
    tokenId,
    tokenType: asString(raw.token_type),
    imageUrl: asString(raw.image_url),
    traits,
  };
}

/** NFTs owned by one wallet on one chain via Blockscout (≤1 page). */
export async function fetchChainNftsCore(chain, wallet, deps) {
  const host = blockscoutHost(chain);
  if (!host) throw new Error('No public Blockscout instance for this chain');
  const fetchPrimary = deps.fetchJsonPrimary ?? deps.fetchJson;
  const json = await fetchPrimary(
    `https://${host}/api/v2/addresses/${wallet.address}/nft`,
  );
  const items = Array.isArray(json?.items) ? json.items : [];
  return items.map((raw) => mapNft(raw, chain)).filter((n) => n !== null);
}

/** Map one Alchemy NFT v3 ownedNfts item to the LiveNft shape. */
export function mapAlchemyNft(raw, chain) {
  const contractAddress = asString(raw?.contract?.address);
  const tokenIdRaw = raw?.tokenId;
  if (!contractAddress || typeof tokenIdRaw !== 'string' || tokenIdRaw === '') {
    return null;
  }
  let tokenId = tokenIdRaw;
  try {
    tokenId = BigInt(tokenIdRaw).toString();
  } catch {
    // Keep the raw id string.
  }
  const collection =
    asString(raw?.contract?.name) ??
    asString(raw?.contract?.symbol) ??
    'Unknown Collection';
  const title = asString(raw?.name) ?? `${collection} #${tokenId}`;
  const imageUrl =
    asString(raw?.image?.cachedUrl) ??
    asString(raw?.image?.pngUrl) ??
    asString(raw?.image?.originalUrl) ??
    asString(raw?.image?.thumbnailUrl);
  const attrs = raw?.raw?.metadata?.attributes;
  const traits = Array.isArray(attrs)
    ? attrs
        .filter((a) => typeof a === 'object' && a !== null)
        .map((a) => ({
          trait: String(a.trait_type ?? 'Trait'),
          value: String(a.value ?? '—'),
        }))
        .slice(0, 12)
    : [];
  return {
    id: `${chain}:${contractAddress.toLowerCase()}:${tokenId}`,
    title,
    collection,
    chain,
    contractAddress,
    tokenId,
    tokenType: asString(raw?.tokenType),
    imageUrl,
    traits,
  };
}

/**
 * Alchemy NFT v3 provider. `alchemyGet(network, pathAndQuery)` is
 * injected by the server route (key + timeout) or a test mock.
 * One page of 100 — the render cap is 60, and totalFetched is
 * reported from what was actually fetched, never invented.
 */
export async function fetchAlchemyNfts(chain, wallet, alchemyGet) {
  const network = ALCHEMY_NETWORKS[chain];
  if (!network) throw new Error('No Alchemy network for this chain');
  const json = await alchemyGet(
    network,
    `getNFTsForOwner?owner=${wallet.address}&withMetadata=true&pageSize=100`,
  );
  const items = Array.isArray(json?.ownedNfts) ? json.ownedNfts : [];
  return items
    .map((raw) => mapAlchemyNft(raw, chain))
    .filter((n) => n !== null);
}

const NFT_RENDER_CAP = 60;

/** Merge serialized NftResults: concat, cap 60, sum totals. */
export function mergeNftResults(results) {
  const all = [];
  let totalFetched = 0;
  const errorByChain = new Map();
  const unavailable = new Set();
  for (const r of results) {
    all.push(...r.nfts);
    totalFetched += r.totalFetched;
    for (const e of r.errors) {
      if (!errorByChain.has(e.chain)) errorByChain.set(e.chain, e.message);
    }
    for (const c of r.unavailable) unavailable.add(c);
  }
  const sources = new Set(results.map((r) => r.source).filter(Boolean));
  return {
    nfts: all.slice(0, NFT_RENDER_CAP),
    totalFetched,
    errors: [...errorByChain.entries()].map(([chain, message]) => ({
      chain,
      message,
    })),
    unavailable: [...unavailable],
    ...(sources.size > 0
      ? {
          source:
            sources.has('alchemy') && sources.has('blockscout')
              ? 'alchemy+blockscout'
              : [...sources][0],
        }
      : {}),
  };
}

/**
 * Merged live NFTs across wallets × chains. deps.fetchChainNfts
 * overrides the per-chain source (Alchemy server-side); default is
 * Blockscout. Render-capped; true fetched count reported.
 * deps.onNftPartial mirrors the activity progressive render: it
 * receives the merged-so-far result whenever a chain lands NFTs.
 */
export async function fetchWalletNftsCore(wallets, isAggregated, deps) {
  const unavailable = HISTORY_CHAINS.filter(
    (c) => blockscoutHost(c) === null,
  );
  const fetchChain = deps.fetchChainNfts ?? fetchChainNftsCore;
  const jobs = [];
  for (const wallet of wallets) {
    for (const chain of HISTORY_CHAINS) {
      if (blockscoutHost(chain) !== null) jobs.push({ chain, wallet });
    }
  }
  const perJob = new Array(jobs.length).fill(null);
  await Promise.allSettled(
    jobs.map(async (j, i) => {
      try {
        const raw = await fetchChain(j.chain, j.wallet, deps);
        const nfts = raw.map((n) =>
          isAggregated
            ? { ...n, walletAddress: j.wallet.address, walletLabel: j.wallet.label }
            : n,
        );
        perJob[i] = {
          nfts,
          totalFetched: nfts.length,
          errors: [],
          unavailable: [],
        };
        if (deps.onNftPartial && nfts.length > 0) {
          const partial = mergeNftResults(perJob.filter(Boolean));
          partial.unavailable = unavailable;
          deps.onNftPartial(partial);
        }
      } catch (e) {
        perJob[i] = {
          nfts: [],
          totalFetched: 0,
          errors: [
            {
              chain: j.chain,
              message: e instanceof Error ? e.message : 'Request failed',
            },
          ],
          unavailable: [],
        };
        throw e;
      }
    }),
  );
  const merged = mergeNftResults(perJob);
  merged.unavailable = unavailable;
  return merged;
}
