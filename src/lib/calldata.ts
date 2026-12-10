import {
  decodeFunctionData,
  parseAbiItem,
  toFunctionSelector,
  type Abi,
  type AbiFunction,
} from 'viem';
import { shortenAddress } from './format';
import type { Address } from '../types';

/**
 * Pre-flight calldata decoder — 100% client-side.
 *
 * Common 4-byte selectors are decoded locally with viem against a
 * built-in high-risk & standard DeFi ABI dictionary. Unknown selectors
 * fall back to the public 4byte directory (api.openchain.xyz). Nothing
 * here signs or broadcasts — it only explains what a transaction
 * WOULD do, in plain language, before the visitor signs it elsewhere.
 */

export const MAX_UINT256 = 2n ** 256n - 1n;
/** Amounts at/above this are treated as "unlimited" approvals. */
const UNLIMITED_THRESHOLD = 10n ** 30n;

export function isUnlimitedAmount(raw: bigint): boolean {
  return raw >= UNLIMITED_THRESHOLD;
}

/** "1,000,000" or "MaxUint256 (2²⁵⁶−1)" for the classic unlimited value. */
export function formatAmount(raw: bigint): string {
  if (raw === MAX_UINT256) return 'MaxUint256 (2²⁵⁶−1)';
  return raw.toLocaleString('en-US');
}

export interface Finding {
  severity: 'info' | 'warning' | 'critical';
  text: string;
}

export interface DecodedArg {
  name: string;
  type: string;
  /** Human-readable value (addresses shortened). */
  display: string;
  /** Full value for addresses / long hex (shown on hover). */
  full?: string;
  isAddress?: boolean;
  /** Red highlight — dangerous parameter (unlimited amount, operator…). */
  dangerous?: boolean;
  note?: string;
}

export interface InnerCall {
  selector: string;
  name: string | null;
  /** True when the inner call is an approval / permit. */
  risky: boolean;
  /** True when an inner approval uses an unlimited amount. */
  unlimited: boolean;
}

export interface DecodedCall {
  selector: string;
  known: boolean;
  source: 'builtin' | 'openchain' | 'unknown';
  functionName: string | null;
  signature: string | null;
  args: DecodedArg[];
  spender?: Address;
  operator?: Address;
  token?: Address;
  amount?: { raw: bigint; display: string; unlimited: boolean };
  /** setApprovalForAll approved flag. */
  approved?: boolean;
  innerCalls?: InnerCall[];
  /** True when a multicall contains an unlimited inner approval. */
  innerUnlimited?: boolean;
  findings: Finding[];
  /** Candidate signatures from the 4byte directory (unknown selector). */
  openchainNames?: string[];
}

interface FunctionEntry {
  key: string;
  name: string;
  signature: string;
  abi: string;
  category: 'approval' | 'transfer' | 'swap' | 'batch' | 'other';
  description: string;
}

const FUNCTION_ENTRIES: readonly FunctionEntry[] = [
  {
    key: 'approve',
    name: 'approve',
    signature: 'approve(address,uint256)',
    abi: 'function approve(address spender, uint256 amount)',
    category: 'approval',
    description: 'ERC-20 approval — izinkan spender memakai token ini.',
  },
  {
    key: 'increaseAllowance',
    name: 'increaseAllowance',
    signature: 'increaseAllowance(address,uint256)',
    abi: 'function increaseAllowance(address spender, uint256 addedValue)',
    category: 'approval',
    description: 'Tambah allowance ERC-20 untuk spender.',
  },
  {
    key: 'setApprovalForAll',
    name: 'setApprovalForAll',
    signature: 'setApprovalForAll(address,bool)',
    abi: 'function setApprovalForAll(address operator, bool approved)',
    category: 'approval',
    description: 'Approval koleksi NFT penuh (ERC-721 / ERC-1155).',
  },
  {
    key: 'permit',
    name: 'permit',
    signature: 'permit(address,address,uint256,uint256,uint8,bytes32,bytes32)',
    abi: 'function permit(address owner, address spender, uint256 value, uint256 deadline, uint8 v, bytes32 r, bytes32 s)',
    category: 'approval',
    description: 'EIP-2612 permit — approval via signature, tanpa transaksi approve terpisah.',
  },
  {
    key: 'permit2Approve',
    name: 'approve (Permit2)',
    signature: 'approve(address,address,uint160,uint48)',
    abi: 'function approve(address token, address spender, uint160 amount, uint48 expiration)',
    category: 'approval',
    description: 'Uniswap Permit2 approval — allowance via kontrak Permit2.',
  },
  {
    key: 'transfer',
    name: 'transfer',
    signature: 'transfer(address,uint256)',
    abi: 'function transfer(address to, uint256 amount)',
    category: 'transfer',
    description: 'Kirim token ERC-20 ke alamat lain.',
  },
  {
    key: 'transferFrom',
    name: 'transferFrom',
    signature: 'transferFrom(address,address,uint256)',
    abi: 'function transferFrom(address from, address to, uint256 amount)',
    category: 'transfer',
    description: 'Pindahkan token dari satu alamat ke alamat lain (butuh allowance).',
  },
  {
    key: 'multicall',
    name: 'multicall',
    signature: 'multicall(bytes[])',
    abi: 'function multicall(bytes[] data)',
    category: 'batch',
    description: 'Batch beberapa panggilan dalam satu transaksi.',
  },
  {
    key: 'swapExactTokensForTokens',
    name: 'swapExactTokensForTokens',
    signature: 'swapExactTokensForTokens(uint256,uint256,address[],address,uint256)',
    abi: 'function swapExactTokensForTokens(uint256 amountIn, uint256 amountOutMin, address[] path, address to, uint256 deadline)',
    category: 'swap',
    description: 'Swap token via router (Uniswap-style).',
  },
  {
    key: 'execute',
    name: 'execute',
    signature: 'execute(bytes,bytes[],uint256)',
    abi: 'function execute(bytes commands, bytes[] inputs, uint256 deadline)',
    category: 'other',
    description: 'Uniswap Universal Router execute — perintah di dalam tidak di-decode di sini.',
  },
];

const SELECTOR_MAP: ReadonlyMap<string, FunctionEntry> = new Map(
  FUNCTION_ENTRIES.map((e) => [
    toFunctionSelector(parseAbiItem(e.abi) as AbiFunction).toLowerCase(),
    e,
  ]),
);

const ADDRESS_RE = /^0x[0-9a-fA-F]{40}$/;

function asAddress(v: unknown): Address | undefined {
  return typeof v === 'string' && ADDRESS_RE.test(v)
    ? (v as Address)
    : undefined;
}

function asBigint(v: unknown): bigint | undefined {
  return typeof v === 'bigint' ? v : undefined;
}

function formatDecodedArg(
  name: string,
  type: string,
  value: unknown,
): DecodedArg {
  if (typeof value === 'bigint') {
    return { name, type, display: formatAmount(value) };
  }
  if (typeof value === 'string') {
    if (ADDRESS_RE.test(value)) {
      return {
        name,
        type,
        display: shortenAddress(value, 6),
        full: value,
        isAddress: true,
      };
    }
    if (type.startsWith('bytes')) {
      const bytes = Math.max(0, (value.length - 2) / 2);
      return {
        name,
        type,
        display: `${value.slice(0, 18)}… (${bytes} bytes)`,
        full: value,
      };
    }
    return { name, type, display: value };
  }
  if (typeof value === 'boolean') {
    return { name, type, display: value ? 'true' : 'false' };
  }
  if (Array.isArray(value)) {
    if (value.length === 0) return { name, type, display: '[] (kosong)' };
    const items = value.map((v) =>
      typeof v === 'string' && ADDRESS_RE.test(v)
        ? shortenAddress(v)
        : typeof v === 'string' && v.startsWith('0x')
          ? `${v.slice(0, 10)}…`
          : typeof v === 'bigint'
            ? formatAmount(v)
            : String(v),
    );
    return { name, type, display: items.join(', ') };
  }
  return { name, type, display: String(value) };
}

/** Decode one calldata blob. Depth 1 = shallow (no multicall recursion). */
function decodeInternal(data: string, depth: 0 | 1): DecodedCall {
  const clean = data.trim();
  if (clean === '' || clean === '0x') {
    return {
      selector: '0x',
      known: true,
      source: 'builtin',
      functionName: '(native transfer)',
      signature: null,
      args: [],
      findings: [
        {
          severity: 'info',
          text: 'Native transfer — tidak ada calldata, tidak ada pemanggilan fungsi.',
        },
      ],
    };
  }
  if (!/^0x[0-9a-fA-F]*$/.test(clean) || clean.length % 2 !== 0) {
    return {
      selector: '',
      known: false,
      source: 'unknown',
      functionName: null,
      signature: null,
      args: [],
      findings: [
        {
          severity: 'warning',
          text: 'Calldata bukan hex yang valid (harus 0x + karakter hex genap).',
        },
      ],
    };
  }
  const selector = clean.slice(0, 10).toLowerCase();
  const entry = SELECTOR_MAP.get(selector);
  if (!entry) {
    return {
      selector,
      known: false,
      source: 'unknown',
      functionName: null,
      signature: null,
      args: [],
      findings: [
        {
          severity: 'warning',
          text: `Selector ${selector} tidak ada di kamus lokal — coba lookup 4byte directory.`,
        },
      ],
    };
  }
  return decodeWithEntry(entry, clean, depth);
}

function decodeWithEntry(
  entry: FunctionEntry,
  data: string,
  depth: 0 | 1,
): DecodedCall {
  const item = parseAbiItem(entry.abi) as AbiFunction;
  const selector = data.slice(0, 10).toLowerCase();
  const base: Omit<DecodedCall, 'args' | 'findings'> = {
    selector,
    known: true,
    source: 'builtin',
    functionName: entry.name,
    signature: entry.signature,
  };
  let list: readonly unknown[];
  try {
    const decoded = decodeFunctionData({
      abi: [item] as unknown as Abi,
      data: data as `0x${string}`,
    });
    list = decoded.args as readonly unknown[];
  } catch {
    return {
      ...base,
      args: [],
      findings: [
        {
          severity: 'warning',
          text: `Selector cocok dengan ${entry.name}, tapi argumen gagal di-decode (panjang / data tidak sesuai ABI).`,
        },
      ],
    };
  }
  const args: DecodedArg[] = (item.inputs ?? []).map((input, i) =>
    formatDecodedArg(input.name ?? `arg${i}`, input.type, list[i]),
  );
  const findings: Finding[] = [];

  const amountOf = (
    raw: bigint | undefined,
  ): { raw: bigint; display: string; unlimited: boolean } | undefined =>
    raw === undefined
      ? undefined
      : {
          raw,
          display: formatAmount(raw),
          unlimited: isUnlimitedAmount(raw),
        };

  switch (entry.key) {
    case 'approve':
    case 'increaseAllowance': {
      const spender = asAddress(list[0]);
      const amount = amountOf(asBigint(list[1]));
      if (amount?.unlimited) {
        findings.push({
          severity: 'critical',
          text: 'Unlimited approval — spender bisa memindahkan SEMUA token ini dari wallet kamu, selamanya (sampai di-revoke).',
        });
        if (args[1]) {
          args[1].dangerous = true;
          args[1].note = 'Jumlah tidak terbatas';
        }
      } else if (amount) {
        findings.push({
          severity: 'info',
          text: `Approval terbatas ${amount.display} token — spender hanya bisa memakai sampai jumlah itu.`,
        });
      }
      if (spender && args[0]) {
        args[0].note = 'Alamat yang diberi izin memakai token kamu';
      }
      return { ...base, args, findings, spender, amount };
    }
    case 'setApprovalForAll': {
      const operator = asAddress(list[0]);
      const approved = list[1] === true;
      if (approved) {
        findings.push({
          severity: 'critical',
          text: 'Full NFT collection approval — operator bisa memindahkan SEMUA NFT di koleksi ini dari wallet kamu.',
        });
        if (args[0]) {
          args[0].dangerous = true;
          args[0].note = 'Operator yang diberi kuasa penuh atas koleksi';
        }
        if (args[1]) args[1].dangerous = true;
      } else {
        findings.push({
          severity: 'info',
          text: 'Mencabut approval koleksi — operator tidak lagi bisa memindahkan NFT ini.',
        });
      }
      return { ...base, args, findings, operator, approved };
    }
    case 'permit':
    case 'permit2Approve': {
      // permit: (owner, spender, value, …) — permit2: (token, spender, amount, …)
      // Both put spender at index 1 and amount at index 2.
      const token =
        entry.key === 'permit2Approve' ? asAddress(list[0]) : undefined;
      const spender = asAddress(list[1]);
      const amount = amountOf(asBigint(list[2]));
      if (amount?.unlimited) {
        findings.push({
          severity: 'critical',
          text: 'Unlimited approval via signature — spender bisa memindahkan SEMUA token ini tanpa transaksi approve terpisah.',
        });
        const amountIdx = 2;
        if (args[amountIdx]) {
          args[amountIdx].dangerous = true;
          args[amountIdx].note = 'Jumlah tidak terbatas';
        }
      } else {
        findings.push({
          severity: 'warning',
          text: 'Approval via signature (permit) — periksa spender dan jumlah sebelum menandatangani, karena tidak ada transaksi approve yang bisa dibatalkan dulu.',
        });
      }
      return { ...base, args, findings, spender, token, amount };
    }
    case 'transfer':
    case 'transferFrom': {
      findings.push({
        severity: 'info',
        text: 'Transfer token biasa — penerima hanya mendapat jumlah yang tertera.',
      });
      return { ...base, args, findings };
    }
    case 'multicall': {
      const inner = Array.isArray(list[0])
        ? (list[0] as readonly unknown[]).filter(
            (v): v is string => typeof v === 'string',
          )
        : [];
      const innerCalls: InnerCall[] = inner.map((call) => {
        const sel = call.slice(0, 10).toLowerCase();
        const innerEntry = SELECTOR_MAP.get(sel);
        let unlimited = false;
        let risky = false;
        if (
          innerEntry &&
          (innerEntry.category === 'approval' || innerEntry.key === 'permit')
        ) {
          risky = true;
          // One level deep only: never recurse into nested multicalls.
          if (depth === 0 && innerEntry.key !== 'multicall') {
            try {
              const sub = decodeWithEntry(innerEntry, call, 1);
              unlimited = sub.amount?.unlimited ?? false;
            } catch {
              unlimited = false;
            }
          }
        }
        return {
          selector: sel,
          name: innerEntry?.name ?? null,
          risky,
          unlimited,
        };
      });
      const riskyCount = innerCalls.filter((c) => c.risky).length;
      const innerUnlimited = innerCalls.some((c) => c.unlimited);
      if (innerUnlimited) {
        findings.push({
          severity: 'critical',
          text: 'Multicall ini berisi approval dengan jumlah TIDAK TERBATAS di dalamnya — periksa tiap panggilan sebelum sign.',
        });
      } else if (riskyCount > 0) {
        findings.push({
          severity: 'warning',
          text: `Multicall berisi ${inner.length} panggilan, termasuk ${riskyCount} approval — periksa tiap panggilan di dalamnya.`,
        });
      } else {
        findings.push({
          severity: 'info',
          text: `Batch ${inner.length} panggilan — tidak ada approval di dalamnya.`,
        });
      }
      return { ...base, args, findings, innerCalls, innerUnlimited };
    }
    case 'swapExactTokensForTokens': {
      findings.push({
        severity: 'info',
        text: 'Swap via router — token masuk/keluar mengikuti path; slippage dibatasi amountOutMin.',
      });
      return { ...base, args, findings };
    }
    case 'execute': {
      findings.push({
        severity: 'warning',
        text: 'Universal Router execute — perintah di dalam (commands/inputs) tidak di-decode di sini; periksa manual sebelum sign.',
      });
      return { ...base, args, findings };
    }
    default: {
      return { ...base, args, findings };
    }
  }
}

/** Decode calldata against the built-in dictionary. */
export function decodeCalldata(data: string): DecodedCall {
  return decodeInternal(data, 0);
}

/** 4byte directory lookup (openchain.xyz) for an unknown selector. */
export async function lookupSelectorOpenChain(
  selector: string,
): Promise<string[]> {
  try {
    const res = await fetch(
      `https://api.openchain.xyz/signature-database/v1/lookup?function=${selector}&filter=true`,
      { signal: AbortSignal.timeout(10000) },
    );
    if (!res.ok) return [];
    const json = (await res.json()) as {
      ok?: boolean;
      result?: { function?: Record<string, { name: string }[]> };
    };
    const list =
      json.result?.function?.[selector.toLowerCase()] ??
      json.result?.function?.[selector] ??
      [];
    return [...new Set(list.map((x) => x.name))].slice(0, 5);
  } catch {
    return [];
  }
}

/**
 * Try decoding with a signature from the 4byte directory, e.g.
 * "transfer(address,uint256)". Returns null when the signature does
 * not match the calldata.
 */
export function decodeWithSignature(
  name: string,
  data: string,
): DecodedCall | null {
  try {
    const item = parseAbiItem(`function ${name}`) as AbiFunction;
    const decoded = decodeFunctionData({
      abi: [item] as unknown as Abi,
      data: data as `0x${string}`,
    });
    const list = decoded.args as readonly unknown[];
    const args: DecodedArg[] = (item.inputs ?? []).map((input, i) =>
      formatDecodedArg(input.name ?? `arg${i}`, input.type, list[i]),
    );
    const selector = data.slice(0, 10).toLowerCase();
    // Best-effort spender/operator extraction from common arg names.
    const byName = (n: string): Address | undefined => {
      const idx = (item.inputs ?? []).findIndex(
        (input) => input.name === n,
      );
      return idx >= 0 ? asAddress(list[idx]) : undefined;
    };
    const spender = byName('spender');
    const operator = byName('operator');
    return {
      selector,
      known: true,
      source: 'openchain',
      functionName: item.name ?? name,
      signature: name,
      args,
      spender,
      operator,
      findings: [
        {
          severity: 'info',
          text: `Fungsi ditemukan di 4byte directory (${name}) — argumen di-decode dari signature publik, bukan kamus lokal.`,
        },
      ],
    };
  } catch {
    return null;
  }
}

/* ------------------------------ Verdict ------------------------------ */

export type Verdict = 'safe' | 'caution' | 'critical';

/** Minimal reputation facts the verdict needs (mapped from scanContractRisk). */
export interface ReputationSummary {
  hasCode: boolean;
  verified: boolean;
  honeypot: boolean | null;
  cannotSellAll: boolean | null;
}

export interface VerdictResult {
  verdict: Verdict;
  title: string;
  reasons: string[];
}

export function computeVerdict(
  decoded: DecodedCall,
  target: ReputationSummary | null,
  spender: ReputationSummary | null,
  valueWei: bigint,
): VerdictResult {
  const reasons: string[] = [];
  let critical = false;
  let caution = false;

  // Plain native transfer — nothing to decode.
  if (decoded.functionName === '(native transfer)') {
    if (target && !target.hasCode) {
      reasons.push(
        'Native transfer ke EOA — tidak ada kode kontrak di alamat tujuan.',
      );
    } else {
      reasons.push(
        'Transfer native biasa tanpa calldata — tidak ada fungsi yang dipanggil.',
      );
    }
    return { verdict: 'safe', title: 'SAFE TO PROCEED', reasons };
  }

  if (target) {
    if (!target.hasCode) {
      caution = true;
      reasons.push(
        'Alamat tujuan bukan kontrak (EOA) tapi ada calldata — panggilan ini tidak akan mengeksekusi kode apa pun.',
      );
    } else {
      if (target.honeypot === true) {
        critical = true;
        reasons.push('Target terdeteksi honeypot oleh GoPlus.');
      }
      if (target.cannotSellAll === true) {
        critical = true;
        reasons.push(
          'Token target tidak bisa dijual semua oleh holder (cannotSellAll).',
        );
      }
      if (!target.verified) {
        caution = true;
        reasons.push(
          'Source code target tidak terverifikasi di Sourcify.',
        );
      }
    }
  } else {
    caution = true;
    reasons.push(
      'Reputasi target tidak bisa diperiksa (API / RPC tidak menjawab).',
    );
  }

  if (decoded.approved === true) {
    critical = true;
    reasons.push(
      'setApprovalForAll(true) — operator bisa memindahkan SEMUA NFT di koleksi ini.',
    );
  }

  if (decoded.amount?.unlimited) {
    const spenderUnverified = !spender || !spender.verified;
    if (spenderUnverified) {
      critical = true;
      reasons.push(
        'Unlimited approval ke spender yang tidak terverifikasi.',
      );
    } else {
      caution = true;
      reasons.push(
        'Unlimited approval — jumlah tidak terbatas, meski spender terverifikasi.',
      );
    }
  }

  if (decoded.innerUnlimited) {
    critical = true;
    reasons.push(
      'Multicall berisi approval tidak terbatas di dalamnya.',
    );
  } else if ((decoded.innerCalls?.filter((c) => c.risky).length ?? 0) > 0) {
    caution = true;
    reasons.push('Multicall berisi panggilan approval di dalamnya.');
  }

  if (spender) {
    if (spender.honeypot === true) {
      critical = true;
      reasons.push('Spender terdeteksi honeypot oleh GoPlus.');
    }
    if (!spender.hasCode) {
      caution = true;
      reasons.push(
        'Spender adalah EOA (wallet), bukan kontrak — ia bisa memindahkan token yang di-approve secara langsung.',
      );
    } else if (!spender.verified) {
      caution = true;
      reasons.push('Source code spender tidak terverifikasi di Sourcify.');
    }
  }

  if (!decoded.known) {
    caution = true;
    reasons.push(
      'Selector tidak dikenal — fungsi tidak ada di kamus lokal maupun 4byte directory.',
    );
    if (valueWei > 0n) {
      caution = true;
      reasons.push(
        'Transaksi membawa native value ke fungsi yang tidak dikenal.',
      );
    }
  }

  if (decoded.findings.some((f) => f.text.includes('Universal Router'))) {
    caution = true;
    reasons.push('Universal Router execute — perintah di dalamnya tidak di-decode.');
  }

  if (critical) {
    return {
      verdict: 'critical',
      title: 'CRITICAL RISK: FLAGGED SPENDER',
      reasons,
    };
  }
  if (caution) {
    return {
      verdict: 'caution',
      title: 'CAUTION: UNVERIFIED / UNLIMITED APPROVAL',
      reasons,
    };
  }
  reasons.push(
    'Fungsi dikenal, target terverifikasi, dan tidak ada approval tidak terbatas.',
  );
  return { verdict: 'safe', title: 'SAFE TO PROCEED', reasons };
}
