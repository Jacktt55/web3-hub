/**
 * Shared contract-risk scan core — used by BOTH the Vercel
 * serverless route (api/contract-scan.js, server-side proxy so
 * browser CORS/rate-limits never bite) and the browser bundle
 * (src/lib/live.ts fallback for GitHub Pages, which has no
 * serverless functions). One implementation, identical honest
 * failure semantics on both paths:
 *   - eth_getCode failure THROWS. Swallowing it as '0x' would
 *     report a real contract as "not a contract (EOA)" whenever
 *     the RPC is down.
 *   - Sourcify 404 = genuinely not verified; network failure /
 *     5xx = verification UNKNOWN, never rendered "unverified".
 *   - GoPlus failure = null (pills show "Unknown"), never a
 *     guessed green/red.
 *   - owner() failure = null (not Ownable / unknown).
 *
 * I/O is injected: deps.rpcCall(chain, method, params) and
 * deps.fetchText(url) -> { ok, status, text } (throws on network
 * failure), deps.fetchJson(url) -> parsed JSON (throws on
 * failure). The browser injects its public-RPC client (custom
 * Ethereum RPC aware); the server injects bounded-timeout fetches.
 */

export const SCAN_CHAIN_ID_NUMBERS = {
  ethereum: 1,
  bsc: 56,
  base: 8453,
  arbitrum: 42161,
  polygon: 137,
};

const GOPLUS_CHAIN_IDS = {
  ethereum: 1,
  bsc: 56,
  base: 8453,
  arbitrum: 42161,
  polygon: 137,
};

/** Chains the scanner accepts (allowlist for the API route). */
export const SCAN_CHAINS = Object.keys(SCAN_CHAIN_ID_NUMBERS);

const OWNER_SELECTOR = '0x8da5cb5b';

function decodeAddress(hex) {
  const clean = hex.startsWith('0x') ? hex.slice(2) : hex;
  return `0x${clean.slice(-40)}`;
}

/**
 * Bytecode presence + Sourcify verification.
 * Throws when eth_getCode fails on every endpoint.
 */
export async function scanContractBase(address, chain, deps) {
  const chainId = SCAN_CHAIN_ID_NUMBERS[chain];
  const [code, sourcify] = await Promise.all([
    deps.rpcCall(chain, 'eth_getCode', [address, 'latest']),
    deps
      .fetchText(`https://sourcify.dev/server/v2/contract/${chainId}/${address}`)
      .then((r) => ({
        text: r.ok ? r.text : '',
        unknown: !r.ok && r.status !== 404,
      }))
      .catch(() => ({ text: '', unknown: true })),
  ]);
  const codeHex = typeof code === 'string' ? code : '0x';
  const hasCode = codeHex !== '0x' && codeHex.length > 2;
  const verified =
    /"(creationMatch|runtimeMatch|match)"\s*:\s*"(exact_match|partial_match)"/.test(
      sourcify.text,
    );
  const verificationUnknown = hasCode && !verified && sourcify.unknown;
  if (!hasCode) {
    return {
      verified: false,
      verificationUnknown: false,
      hasCode: false,
      score: 0,
      risk: 'low',
      flags: ['This address is not a contract (EOA or not deployed yet)'],
    };
  }
  if (verified) {
    return {
      verified: true,
      verificationUnknown: false,
      hasCode: true,
      score: 90,
      risk: 'low',
      flags: [],
    };
  }
  return {
    verified: false,
    verificationUnknown,
    hasCode: true,
    score: 55,
    risk: 'medium',
    flags: [
      verificationUnknown
        ? 'Source verification unknown — Sourcify unreachable'
        : 'Source not verified on Sourcify',
      'Check bytecode & owner before interacting',
    ],
  };
}

/** Parse a GoPlus token_security payload; null when unusable. */
export function parseGoPlusSecurity(json, address) {
  if (!json || json.code !== 1 || !json.result) return null;
  const r =
    json.result[address.toLowerCase()] ?? Object.values(json.result)[0];
  if (!r) return null;
  const num = (v) => {
    const n =
      typeof v === 'string'
        ? Number.parseFloat(v)
        : typeof v === 'number'
          ? v
          : Number.NaN;
    return Number.isFinite(n) ? n : null;
  };
  const flag = (v) =>
    v === '1' || v === 1 ? true : v === '0' || v === 0 ? false : null;
  const holders = Array.isArray(r.holders) ? r.holders : [];
  const locked = holders.reduce(
    (s, h) => s + (h.is_locked === 1 ? (num(h.percent) ?? 0) : 0),
    0,
  );
  return {
    isHoneypot: flag(r.is_honeypot),
    buyTax: num(r.buy_tax),
    sellTax: num(r.sell_tax),
    ownerAddress:
      typeof r.owner_address === 'string' ? r.owner_address : null,
    canTakeBackOwnership: flag(r.can_take_back_ownership),
    isOpenSource: flag(r.is_open_source),
    isInDex: flag(r.is_in_dex),
    isMintable: flag(r.is_mintable),
    cannotBuy: flag(r.cannot_buy),
    cannotSellAll: flag(r.cannot_sell_all),
    lockedLpPercent: holders.length > 0 ? locked : null,
  };
}

/**
 * GoPlus token_security (public, no key). Null on any failure —
 * the caller shows the local live checks instead of pretending
 * the data exists.
 */
export async function fetchGoPlusCore(chain, address, deps) {
  const chainId = GOPLUS_CHAIN_IDS[chain];
  if (!chainId) return null;
  try {
    const json = await deps.fetchJson(
      `https://api.gopluslabs.io/api/v1/token_security/${chainId}?contract_addresses=${address}`,
    );
    return parseGoPlusSecurity(json, address);
  } catch {
    return null;
  }
}

/** owner() (Ownable) via eth_call — null when the call fails. */
export async function fetchContractOwnerCore(chain, address, deps) {
  try {
    const raw = await deps.rpcCall(chain, 'eth_call', [
      { to: address, data: OWNER_SELECTOR },
      'latest',
    ]);
    if (typeof raw !== 'string' || raw === '0x') return null;
    return decodeAddress(raw);
  } catch {
    return null;
  }
}

/**
 * Full contract risk check: bytecode + Sourcify in parallel with
 * owner() and GoPlus. Throws only when the base scan cannot run
 * (RPC down) — callers render a live-error state, never "EOA".
 */
export async function scanContractCore(address, chain, deps) {
  const [base, owner, goplus] = await Promise.all([
    scanContractBase(address, chain, deps),
    fetchContractOwnerCore(chain, address, deps),
    fetchGoPlusCore(chain, address, deps),
  ]);
  return {
    address,
    chain,
    hasCode: base.hasCode,
    verified: base.verified,
    verificationUnknown: base.verificationUnknown,
    owner,
    goplus,
  };
}
