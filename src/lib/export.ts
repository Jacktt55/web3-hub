/**
 * Portfolio export builders + Blob download — pure, dependency-free.
 *
 * Two safety rules, both applied to every CSV string cell:
 * 1. RFC-4180 escaping — a field containing a comma, a double quote,
 *    or a newline is wrapped in double quotes and embedded double
 *    quotes are doubled.
 * 2. Formula-injection sanitization — a cell whose first non-space
 *    character is `=`, `+`, `-`, or `@` gets a leading single quote
 *    (`'`), so a malicious airdrop token name such as
 *    `=cmd|' /C calc'!A0` can never execute as a spreadsheet formula
 *    when the CSV is opened in Excel / Sheets. The quote is visible
 *    in the cell, which is the point: the text is data, not code.
 *
 * This module has no imports on purpose: it stays headless-testable
 * with `node --experimental-strip-types`.
 */

export interface ExportHoldingInput {
  walletLabel: string;
  /** Display name of the chain, e.g. "Ethereum". */
  chain: string;
  name: string;
  symbol: string;
  /** ERC-20 contract address, or the literal "Native" for gas assets. */
  contract: string;
  balance: number;
  /** Unit price already converted to the display currency. */
  unitPrice?: number;
  /** Total value already converted to the display currency. */
  totalValue?: number;
  /** Canonical USD values (for the JSON backup's USD fields). */
  unitPriceUsd?: number;
  totalValueUsd?: number;
  /** 24h change in percent. */
  change24h?: number;
}

export interface ExportActivityInput {
  /** ISO-8601 timestamp, or '' when the source has none. */
  timestampIso: string;
  walletLabel: string;
  /** '' when the source does not attribute a chain (demo log). */
  chain: string;
  type: string;
  asset: string;
  amount: string;
  value: string;
  status: string;
  /** '' when the source has no hash — never invent one. */
  txHash: string;
}

export interface ExportWatchlistEntry {
  label: string;
  address: string;
}

export interface ExportPreferences {
  baseCurrency: string;
  dustThreshold: number;
  refreshInterval: number;
  watchlist: ExportWatchlistEntry[];
}

/** Characters that turn a spreadsheet cell into a formula. */
const FORMULA_TRIGGERS = new Set(['=', '+', '-', '@']);

/**
 * Prefix a leading single quote when the cell would otherwise be
 * interpreted as a formula. Leading spaces/tabs are ignored when
 * deciding (Excel trims them), but the original value is kept
 * intact — only the quote is added in front.
 */
export function sanitizeCsvCell(value: string): string {
  const first = value.replace(/^[\s]+/, '')[0];
  if (first !== undefined && FORMULA_TRIGGERS.has(first)) {
    return `'${value}`;
  }
  return value;
}

/** RFC-4180 field escaping: quote when the field needs it. */
export function escapeCsvCell(value: string): string {
  if (/[",\r\n]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

/** One CSV cell: sanitize against formula injection, then escape. */
export function csvCell(value: string): string {
  return escapeCsvCell(sanitizeCsvCell(value));
}

/** A number as a plain, ungrouped CSV value (no thousands commas). */
export function csvNumber(
  value: number | undefined,
  decimals = 2,
): string {
  if (value === undefined || !Number.isFinite(value)) return '';
  return String(Number(value.toFixed(decimals)));
}

/** Join pre-shaped string rows into RFC-4180 text (CRLF lines). */
export function toCsv(rows: string[][]): string {
  return `${rows.map((r) => r.map(csvCell).join(',')).join('\r\n')}\r\n`;
}

/** `YYYY-MM-DD` (UTC) for the `trashgod-*-YYYY-MM-DD.*` filenames. */
export function exportDateStamp(d: Date = new Date()): string {
  return d.toISOString().slice(0, 10);
}

export function buildHoldingsCsv(
  holdings: ExportHoldingInput[],
  currency: string,
): string {
  const header = [
    'Wallet Label',
    'Chain',
    'Token Name',
    'Symbol',
    'Contract Address',
    'Balance',
    `Unit Price (${currency})`,
    `Total Value (${currency})`,
    '24h Change %',
  ];
  const rows = holdings.map((h) => [
    h.walletLabel,
    h.chain,
    h.name,
    h.symbol,
    h.contract,
    csvNumber(h.balance, 8),
    csvNumber(h.unitPrice, 6),
    csvNumber(h.totalValue, 2),
    csvNumber(h.change24h, 2),
  ]);
  return toCsv([header, ...rows]);
}

export function buildActivityCsv(rows: ExportActivityInput[]): string {
  const header = [
    'ISO Timestamp',
    'Wallet Label',
    'Chain',
    'Type',
    'Asset',
    'Amount',
    'Value',
    'Status',
    'Tx Hash',
  ];
  const body = rows.map((a) => [
    a.timestampIso,
    a.walletLabel,
    a.chain,
    a.type,
    a.asset,
    a.amount,
    a.value,
    a.status,
    a.txHash,
  ]);
  return toCsv([header, ...body]);
}

export interface PortfolioBackupInput {
  exportedAt: string;
  scopeLabel: string;
  baseCurrency: string;
  holdings: ExportHoldingInput[];
  activity: ExportActivityInput[];
  /** True when the activity rows are the demo log, not real history. */
  activityIsDemo: boolean;
  preferences: ExportPreferences;
}

/**
 * Full JSON backup — structured holdings, activity, and
 * non-sensitive preferences. It NEVER contains private keys, seed
 * phrases, or secrets: TrashGod Vault is read-only and never stores
 * them anywhere, so there is nothing of that kind to export.
 */
export function buildPortfolioJson(input: PortfolioBackupInput): string {
  const doc = {
    app: 'TrashGod Vault',
    exportedAt: input.exportedAt,
    scope: input.scopeLabel,
    baseCurrency: input.baseCurrency,
    holdings: input.holdings.map((h) => ({
      walletLabel: h.walletLabel,
      chain: h.chain,
      name: h.name,
      symbol: h.symbol,
      contractAddress: h.contract,
      balance: h.balance,
      unitPrice: h.unitPrice ?? null,
      totalValue: h.totalValue ?? null,
      unitPriceUsd: h.unitPriceUsd ?? null,
      totalValueUsd: h.totalValueUsd ?? null,
      change24hPct: h.change24h ?? null,
    })),
    activity: {
      demo: input.activityIsDemo,
      rows: input.activity.map((a) => ({
        timestampIso: a.timestampIso || null,
        walletLabel: a.walletLabel,
        chain: a.chain || null,
        type: a.type,
        asset: a.asset,
        amount: a.amount,
        value: a.value,
        status: a.status,
        txHash: a.txHash || null,
      })),
    },
    preferences: input.preferences,
    note: 'This backup contains no private keys, seed phrases, or secrets. TrashGod Vault is read-only and never stores them.',
  };
  return `${JSON.stringify(doc, null, 2)}\n`;
}

/** Client-side file download via a Blob URL (no server round-trip). */
export function downloadBlob(
  filename: string,
  content: string,
  mimeType: string,
): void {
  const blob = new Blob([content], { type: `${mimeType};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
