import type {
  Address,
  ChainId,
  LiveApproval,
  LiveNft,
  LiveTokenTransfer,
  LiveTx,
  LiveTxKind,
} from '../types';

/**
 * Live on-chain history via free public Blockscout v2 APIs.
 *
 * Verified 2026-12-12 with the vitalik.eth address:
 * - ethereum (eth.blockscout.com): HTTP 200, CORS `*`, tx + NFT
 *   endpoints return real items.
 * - base / arbitrum / polygon (*.blockscout.com): instances exist
 *   but answered Cloudflare bot challenges to datacenter IPs;
 *   browser visitors may or may not get through, so every chain is
 *   fetched independently and a blocked chain renders an honest
 *   per-chain error — never mock data.
 * - bsc: no public Blockscout instance exists (bsc.blockscout.com
 *   and bnb.blockscout.com both 404) and Routescan's free tier is
 *   Ethereum-only, so BSC history is honestly unavailable here;
 *   the Activity view links out to BscScan instead.
 *
 * Rate-limit manners: one request per chain per address set, a
 * 60s in-memory cache, in-flight dedupe, no polling loops.
 *
 * Token amounts (verified 2026-12-12): the /transactions items do
 * NOT embed token_transfers, so ERC-20 movements come from the
 * separate /addresses/{address}/token-transfers endpoint (items
 * carry transaction_hash, total {decimals, value}, token {symbol,
 * decimals, type, address_hash}, from/to) and are merged onto
 * transactions by hash. Approval token metadata comes from
 * /tokens/{contract} (symbol + decimals).
 */

/** Chains with a public Blockscout instance; null = none exists. */
const BLOCKSCOUT_HOSTS: Partial<Record<ChainId, string>> = {
  ethereum: 'eth.blockscout.com',
  base: 'base.blockscout.com',
  arbitrum: 'arbitrum.blockscout.com',
  polygon: 'polygon.blockscout.com',
};

/** EVM chains the history views cover, in display order. */
export const HISTORY_CHAINS: readonly ChainId[] = [
  'ethereum',
  'bsc',
  'base',
  'arbitrum',
  'polygon',
];

export function blockscoutHost(chain: ChainId): string | null {
  return BLOCKSCOUT_HOSTS[chain] ?? null;
}

export interface ChainFetchError {
  chain: ChainId;
  message: string;
}

export interface WalletRef {
  address: Address;
  label: string;
}

/* ------------------------- classification ------------------------- */

/**
 * Classify a transaction from its explorer method name. Honest by
 * construction: only well-known method-name patterns get a specific
 * kind; everything else with a method is a generic contract call,
 * and a method-less value transfer is a transfer. Unknown methods
 * are never dressed up as swaps/mints.
 */
/** One decoded-input parameter as Blockscout returns it. */
export interface DecodedParam {
  name?: unknown;
  type?: unknown;
  value?: unknown;
}

function paramValue(
  params: readonly DecodedParam[] | null | undefined,
  names: readonly string[],
): unknown {
  if (!params) return undefined;
  for (const p of params) {
    if (typeof p.name === 'string' && names.includes(p.name.toLowerCase())) {
      return p.value;
    }
  }
  return undefined;
}

function isZeroAmount(v: unknown): boolean {
  if (typeof v === 'number') return v === 0;
  if (typeof v !== 'string') return false;
  try {
    return BigInt(v) === 0n;
  } catch {
    return v === '0';
  }
}

function isFalseFlag(v: unknown): boolean {
  return v === false || v === 'false' || v === 0 || v === '0';
}

export function classifyTxKind(
  method: string | null,
  valueWei: bigint,
  to: string | null,
  decodedParams?: readonly DecodedParam[] | null,
  txTypes?: readonly string[] | null,
): LiveTxKind {
  const m = (method ?? '').toLowerCase();
  if (m === '' || m === '0x') {
    // Plain native transfer (or contract creation when `to` is null).
    if (to === null || txTypes?.includes('contract_creation')) {
      return 'contract';
    }
    return 'transfer';
  }
  // Revokes are approvals being withdrawn, distinct from grants:
  // an explicit revoke-named method, approve(spender, 0), or
  // setApprovalForAll(operator, false) — read from the decoded
  // input, never guessed from the method name alone.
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

/* --------------------------- raw shapes --------------------------- */

interface RawTx {
  hash?: unknown;
  timestamp?: unknown;
  from?: { hash?: unknown };
  to?: { hash?: unknown; is_contract?: unknown } | null;
  created_contract?: { hash?: unknown } | null;
  value?: unknown;
  method?: unknown;
  status?: unknown;
  result?: unknown;
  token_transfers?: unknown;
  transaction_types?: unknown;
  decoded_input?: { parameters?: unknown } | null;
}

interface RawTokenTransfer {
  transaction_hash?: unknown;
  timestamp?: unknown;
  type?: unknown;
  token_id?: unknown;
  total?: { decimals?: unknown; value?: unknown; token_id?: unknown } | null;
  token?: {
    address_hash?: unknown;
    name?: unknown;
    symbol?: unknown;
    decimals?: unknown;
    type?: unknown;
  } | null;
  from?: { hash?: unknown };
  to?: { hash?: unknown } | null;
}

interface RawNft {
  id?: unknown;
  image_url?: unknown;
  token_type?: unknown;
  token?: { address_hash?: unknown; name?: unknown; symbol?: unknown };
  metadata?: { name?: unknown; attributes?: unknown } | null;
}

function asString(v: unknown): string | null {
  return typeof v === 'string' && v !== '' ? v : null;
}

/* ----------------------------- cache ------------------------------ */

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

/* --------------------------- transactions -------------------------- */

function parseBigInt(v: unknown): bigint | null {
  if (typeof v === 'bigint') return v;
  if (typeof v === 'number' && Number.isFinite(v)) return BigInt(Math.trunc(v));
  if (typeof v !== 'string' || v.trim() === '') return null;
  try {
    return BigInt(v.trim());
  } catch {
    return null;
  }
}

function parseDecimals(v: unknown): number | null {
  const n = typeof v === 'string' ? Number(v) : v;
  return typeof n === 'number' && Number.isInteger(n) && n >= 0 && n <= 36
    ? n
    : null;
}

function mapTx(raw: RawTx, chain: ChainId, wallet: WalletRef): LiveTx | null {
  const hash = asString(raw.hash);
  const timestampIso = asString(raw.timestamp);
  const from = asString(raw.from?.hash);
  if (!hash || !timestampIso || !from) return null;
  const to = asString(raw.to?.hash);
  const valueWei = parseBigInt(raw.value) ?? 0n;
  const method = asString(raw.method);
  const statusRaw = asString(raw.status) ?? asString(raw.result);
  const status: LiveTx['status'] =
    statusRaw === 'ok' || statusRaw === 'success'
      ? 'success'
      : statusRaw === 'error' || statusRaw === 'failed'
        ? 'failed'
        : 'pending';
  const me = wallet.address.toLowerCase();
  const direction: LiveTx['direction'] =
    from.toLowerCase() === me && to?.toLowerCase() === me
      ? 'self'
      : from.toLowerCase() === me
        ? 'out'
        : 'in';
  const decodedParams = Array.isArray(raw.decoded_input?.parameters)
    ? (raw.decoded_input.parameters as DecodedParam[])
    : null;
  const txTypes = Array.isArray(raw.transaction_types)
    ? raw.transaction_types.filter(
        (t): t is string => typeof t === 'string',
      )
    : null;
  const kind = classifyTxKind(method, valueWei, to, decodedParams, txTypes);
  // Approval details: allowance from the decoded input, token
  // contract = tx `to`. Symbol/decimals are resolved afterwards
  // from the token contract's own metadata (never guessed).
  let approval: LiveApproval | null = null;
  if ((kind === 'approve' || kind === 'revoke') && to) {
    const amount = parseBigInt(
      paramValue(decodedParams, ['amount', 'value', '_value']),
    );
    approval = {
      contractAddress: to,
      symbol: null,
      decimals: null,
      amountRaw: amount,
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
    direction,
    kind,
    method,
    valueWei,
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

function mapTokenTransfer(
  raw: RawTokenTransfer,
  wallet: WalletRef,
): { hash: string; transfer: LiveTokenTransfer } | null {
  const hash = asString(raw.transaction_hash);
  const contractAddress = asString(raw.token?.address_hash);
  const from = asString(raw.from?.hash);
  if (!hash || !contractAddress || !from) return null;
  const to = asString(raw.to?.hash);
  const me = wallet.address.toLowerCase();
  const direction: LiveTokenTransfer['direction'] =
    from.toLowerCase() === me && to?.toLowerCase() === me
      ? 'self'
      : from.toLowerCase() === me
        ? 'out'
        : to?.toLowerCase() === me
          ? 'in'
          : // Transfer between third parties inside a tx the wallet
            // initiated (e.g. swap routing): direction is relative
            // to the wallet only when it is a party; otherwise the
            // leg is still shown, signed by tx direction upstream.
            'self';
  const tokenType = asString(raw.token?.type);
  const isNft = tokenType === 'ERC-721' || tokenType === 'ERC-1155';
  return {
    hash: hash.toLowerCase(),
    transfer: {
      contractAddress,
      symbol: asString(raw.token?.symbol),
      name: asString(raw.token?.name),
      tokenType,
      decimals: parseDecimals(raw.total?.decimals ?? raw.token?.decimals),
      amountRaw: parseBigInt(raw.total?.value) ?? (isNft ? 1n : 0n),
      tokenId: isNft
        ? (asString(raw.token_id) ?? asString(raw.total?.token_id))
        : null,
      direction,
    },
  };
}

interface TokenTransferPage {
  items: RawTokenTransfer[];
  next: { index: number; blockNumber: number } | null;
  oldestIso: string | null;
}

async function fetchTokenTransferPage(
  host: string,
  wallet: WalletRef,
  next: { index: number; blockNumber: number } | null,
): Promise<TokenTransferPage> {
  const query = next
    ? `?index=${next.index}&block_number=${next.blockNumber}`
    : '';
  const json = (await cachedJson(
    `https://${host}/api/v2/addresses/${wallet.address}/token-transfers${query}`,
  )) as {
    items?: RawTokenTransfer[];
    next_page_params?: { index?: unknown; block_number?: unknown } | null;
  };
  const items = json.items ?? [];
  const np = json.next_page_params;
  const nextParams =
    np && typeof np.index === 'number' && typeof np.block_number === 'number'
      ? { index: np.index, blockNumber: np.block_number }
      : null;
  const oldestIso =
    items.length > 0 ? asString(items[items.length - 1].timestamp) : null;
  return { items, next: nextParams, oldestIso };
}

/**
 * Token movements for one wallet on one chain, keyed by tx hash.
 * Pages (≤3) until the fetched range covers the transaction
 * page's oldest timestamp, so older Activity rows still get their
 * token amounts. Enrichment only: a failure here returns what was
 * gathered (possibly empty) and never blanks the transaction
 * list — but it reports `complete: false` so the caller can mark
 * affected rows honestly instead of letting them render as if no
 * token moved. `complete` is also false when the page cap stops
 * pagination before the transaction range is covered.
 */
async function fetchTokenTransfersByHash(
  host: string,
  wallet: WalletRef,
  oldestTxIso: string | null,
): Promise<{ byHash: Map<string, LiveTokenTransfer[]>; complete: boolean }> {
  const byHash = new Map<string, LiveTokenTransfer[]>();
  let next: { index: number; blockNumber: number } | null = null;
  let complete = false;
  for (let page = 0; page < 3; page++) {
    let result: TokenTransferPage;
    try {
      result = await fetchTokenTransferPage(host, wallet, next);
    } catch {
      return { byHash, complete: false };
    }
    for (const raw of result.items) {
      const mapped = mapTokenTransfer(raw, wallet);
      if (!mapped) continue;
      const list = byHash.get(mapped.hash) ?? [];
      list.push(mapped.transfer);
      byHash.set(mapped.hash, list);
    }
    next = result.next;
    if (!next) {
      complete = true;
      break;
    }
    if (
      oldestTxIso &&
      result.oldestIso &&
      result.oldestIso <= oldestTxIso
    ) {
      complete = true;
      break;
    }
  }
  return { byHash, complete };
}

/** Symbol + decimals for one token contract, or nulls if unknown. */
async function fetchTokenInfo(
  host: string,
  contractAddress: string,
): Promise<{ symbol: string | null; decimals: number | null }> {
  try {
    const json = (await cachedJson(
      `https://${host}/api/v2/tokens/${contractAddress}`,
    )) as { symbol?: unknown; decimals?: unknown };
    return {
      symbol: asString(json.symbol),
      decimals: parseDecimals(json.decimals),
    };
  } catch {
    return { symbol: null, decimals: null };
  }
}

export interface ChainTxsResult {
  txs: LiveTx[];
  /**
   * False when token-transfer enrichment could not cover the
   * transaction page (fetch failure after retries, or page cap).
   * Affected rows carry `tokenDataMissing` individually.
   */
  enrichmentComplete: boolean;
}

/** Latest transactions for one wallet on one chain (one API page). */
export async function fetchChainTxs(
  chain: ChainId,
  wallet: WalletRef,
): Promise<ChainTxsResult> {
  const host = blockscoutHost(chain);
  if (!host) throw new Error('No public Blockscout instance for this chain');
  const json = (await cachedJson(
    `https://${host}/api/v2/addresses/${wallet.address}/transactions`,
  )) as { items?: RawTx[] };
  const txs = (json.items ?? [])
    .map((raw) => mapTx(raw, chain, wallet))
    .filter((t): t is LiveTx => t !== null);

  // Enrich with real token movements, merged by tx hash.
  const oldestTxIso =
    txs.length > 0 ? txs[txs.length - 1].timestampIso : null;
  const { byHash: transfersByHash, complete: enrichmentComplete } =
    await fetchTokenTransfersByHash(host, wallet, oldestTxIso);
  for (const tx of txs) {
    tx.tokenTransfers = transfersByHash.get(tx.hash.toLowerCase()) ?? [];
    // The explorer says a token moved but enrichment produced no
    // legs: mark it so the row says "token amount unavailable"
    // instead of the genuinely-no-value "—".
    tx.tokenDataMissing =
      tx.hasTokenTransfer && tx.tokenTransfers.length === 0;
  }

  // Resolve approval token metadata (distinct contracts, capped).
  const approvalContracts = [
    ...new Set(
      txs
        .map((t) => t.approval?.contractAddress.toLowerCase())
        .filter((c): c is string => typeof c === 'string'),
    ),
  ].slice(0, 12);
  if (approvalContracts.length > 0) {
    const infos = await Promise.allSettled(
      approvalContracts.map((c) => fetchTokenInfo(host, c)),
    );
    const infoByContract = new Map<string, { symbol: string | null; decimals: number | null }>();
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
    const symbols: string[] = [];
    for (const t of tx.tokenTransfers) {
      if (t.symbol && !symbols.includes(t.symbol)) symbols.push(t.symbol);
    }
    if (tx.approval?.symbol && !symbols.includes(tx.approval.symbol)) {
      symbols.push(tx.approval.symbol);
    }
    tx.tokenSymbols = symbols;
  }
  return { txs, enrichmentComplete };
}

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

/**
 * Merged live activity across wallets × chains, newest first,
 * capped at 50. One chain failing never blanks the others.
 */
export async function fetchWalletActivity(
  wallets: readonly WalletRef[],
): Promise<ActivityResult> {
  const unavailable = HISTORY_CHAINS.filter(
    (c) => blockscoutHost(c) === null,
  );
  const jobs: { chain: ChainId; wallet: WalletRef }[] = [];
  for (const wallet of wallets) {
    for (const chain of HISTORY_CHAINS) {
      if (blockscoutHost(chain) !== null) jobs.push({ chain, wallet });
    }
  }
  const settled = await Promise.allSettled(
    jobs.map((j) => fetchChainTxs(j.chain, j.wallet)),
  );
  const txs: LiveTx[] = [];
  const errorByChain = new Map<ChainId, string>();
  const enrichmentIncomplete = new Set<ChainId>();
  settled.forEach((result, i) => {
    const { chain } = jobs[i];
    if (result.status === 'fulfilled') {
      txs.push(...result.value.txs);
      if (!result.value.enrichmentComplete) {
        enrichmentIncomplete.add(chain);
      }
    } else if (!errorByChain.has(chain)) {
      errorByChain.set(
        chain,
        result.reason instanceof Error
          ? result.reason.message
          : 'Request failed',
      );
    }
  });
  // Dedupe (same tx can appear for two tracked wallets) + newest first.
  const seen = new Set<string>();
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
    unavailable,
    enrichmentIncomplete: [...enrichmentIncomplete],
  };
}

/* ------------------------------- NFTs ------------------------------ */

function mapNft(raw: RawNft, chain: ChainId): LiveNft | null {
  const tokenId = asString(raw.id);
  const contractAddress = asString(raw.token?.address_hash);
  if (!tokenId || !contractAddress) return null;
  const collection =
    asString(raw.token?.name) ?? asString(raw.token?.symbol) ?? 'Unknown Collection';
  const title = asString(raw.metadata?.name) ?? `${collection} #${tokenId}`;
  const attrs = raw.metadata?.attributes;
  const traits: { trait: string; value: string }[] = Array.isArray(attrs)
    ? attrs
        .filter(
          (a): a is { trait_type?: unknown; value?: unknown } =>
            typeof a === 'object' && a !== null,
        )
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

/** NFTs owned by one wallet on one chain (one API page, ≤50). */
export async function fetchChainNfts(
  chain: ChainId,
  wallet: WalletRef,
): Promise<LiveNft[]> {
  const host = blockscoutHost(chain);
  if (!host) throw new Error('No public Blockscout instance for this chain');
  const json = (await cachedJson(
    `https://${host}/api/v2/addresses/${wallet.address}/nft`,
  )) as { items?: RawNft[] };
  return (json.items ?? [])
    .map((raw) => mapNft(raw, chain))
    .filter((n): n is LiveNft => n !== null);
}

export interface NftResult {
  nfts: LiveNft[];
  /** Total fetched before the render cap (for the "showing X of Y" note). */
  totalFetched: number;
  errors: ChainFetchError[];
  unavailable: ChainId[];
}

const NFT_RENDER_CAP = 60;

/**
 * Merged live NFTs across wallets × chains. Render-capped so a
 * whale wallet cannot hang the page; the true fetched count is
 * reported alongside.
 */
export async function fetchWalletNfts(
  wallets: readonly WalletRef[],
  isAggregated: boolean,
): Promise<NftResult> {
  const unavailable = HISTORY_CHAINS.filter(
    (c) => blockscoutHost(c) === null,
  );
  const jobs: { chain: ChainId; wallet: WalletRef }[] = [];
  for (const wallet of wallets) {
    for (const chain of HISTORY_CHAINS) {
      if (blockscoutHost(chain) !== null) jobs.push({ chain, wallet });
    }
  }
  const settled = await Promise.allSettled(
    jobs.map(async (j) => {
      const nfts = await fetchChainNfts(j.chain, j.wallet);
      return nfts.map((n) =>
        isAggregated
          ? { ...n, walletAddress: j.wallet.address, walletLabel: j.wallet.label }
          : n,
      );
    }),
  );
  const all: LiveNft[] = [];
  const errorByChain = new Map<ChainId, string>();
  settled.forEach((result, i) => {
    const { chain } = jobs[i];
    if (result.status === 'fulfilled') {
      all.push(...result.value);
    } else if (!errorByChain.has(chain)) {
      errorByChain.set(
        chain,
        result.reason instanceof Error
          ? result.reason.message
          : 'Request failed',
      );
    }
  });
  return {
    nfts: all.slice(0, NFT_RENDER_CAP),
    totalFetched: all.length,
    errors: [...errorByChain.entries()].map(([chain, message]) => ({
      chain,
      message,
    })),
    unavailable,
  };
}
