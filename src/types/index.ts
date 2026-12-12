/**
 * Web3 Hub — shared typed data models.
 * Strict TypeScript: no `any`, no enums (erasableSyntaxOnly), all fields
 * explicit. Every feature module imports its models from here.
 */

/** EVM-style address. */
export type Address = `0x${string}`;

/** Supported chains (seed set — extend as live coverage grows). */
export type ChainId =
  | 'ethereum'
  | 'bsc'
  | 'base'
  | 'solana'
  | 'arbitrum'
  | 'polygon'
  | 'bitcoin';

export interface ChainInfo {
  id: ChainId;
  name: string;
  /** Native token symbol, e.g. ETH, BNB, SOL. */
  nativeSymbol: string;
  /** Brand color used for dots, badges and charts. */
  color: string;
  explorer: string;
}

/* ------------------------------------------------------------------ */
/* Pillar 1 — Crypto & DeFi (public market data)                       */
/* ------------------------------------------------------------------ */

export type GasStatus = 'live' | 'estimate' | 'snapshot';

export interface GasFee {
  chain: ChainId;
  /** Current gas price in gwei (0 for Solana-style fee markets). */
  gasPriceGwei: number;
  /** USD cost of a plain native transfer at this gas price. */
  transferUsd: number;
  /** USD cost of a typical swap at this gas price. */
  swapUsd: number;
  updatedAt: string; // ISO 8601
  status: GasStatus;
}

export type PoolCategory = 'lending' | 'lp' | 'staking' | 'vault';
export type PoolRisk = 'low' | 'medium' | 'high';

export interface YieldPool {
  id: string;
  protocol: string;
  pair: string;
  chain: ChainId;
  /** Annual percentage yield. */
  apy: number;
  tvlUsd: number;
  risk: PoolRisk;
  category: PoolCategory;
}

/* ------------------------------------------------------------------ */
/* Pillar 2 — NFT Utility & Showcase (100% live on-chain data)         */
/* ------------------------------------------------------------------ */

/**
 * One real NFT owned by a watched address, read live from the
 * chain's Blockscout instance. No mock items exist anywhere in the
 * app — an empty result renders an honest empty state.
 */
export interface LiveNft {
  /** `${chain}:${contract}:${tokenId}` — stable React key. */
  id: string;
  title: string;
  collection: string;
  chain: ChainId;
  contractAddress: string;
  tokenId: string;
  /** ERC-721 / ERC-1155 as reported by the explorer, when known. */
  tokenType: string | null;
  /** Real artwork URL; null when metadata has none (placeholder tile). */
  imageUrl: string | null;
  traits: { trait: string; value: string }[];
  /**
   * Aggregated mode only: which watched wallet owns this NFT.
   * Absent in single-wallet mode (the owner is the active wallet
   * by definition).
   */
  walletAddress?: Address;
  walletLabel?: string;
}

/** Honest transaction classification derived from explorer data. */
export type LiveTxKind =
  | 'transfer'
  | 'swap'
  | 'approve'
  | 'revoke'
  | 'mint'
  | 'stake'
  | 'contract';

/**
 * One real token movement inside a transaction, read live from the
 * chain's Blockscout token-transfers endpoint.
 */
export interface LiveTokenTransfer {
  /** Token contract address. */
  contractAddress: string;
  /** Token symbol as reported by the explorer (null if unknown). */
  symbol: string | null;
  /** Token name as reported by the explorer (null if unknown). */
  name: string | null;
  /** ERC-20 / ERC-721 / ERC-1155 as reported (null if unknown). */
  tokenType: string | null;
  /** Token decimals for fungible amounts (null if unknown). */
  decimals: number | null;
  /** Raw amount in token base units (1 for a single NFT). */
  amountRaw: bigint;
  /** NFT token id when the transfer is non-fungible. */
  tokenId: string | null;
  /** Direction relative to the watched wallet. */
  direction: 'in' | 'out' | 'self';
}

/**
 * Approval details for approve/revoke transactions, decoded from
 * the transaction input plus the token contract's own metadata.
 * Symbol/decimals stay null when the explorer cannot resolve the
 * token — never guessed.
 */
export interface LiveApproval {
  /** Token contract the approval targets (the tx `to`). */
  contractAddress: string;
  symbol: string | null;
  decimals: number | null;
  /**
   * Raw allowance from the decoded input; null for
   * setApprovalForAll (blanket approval, no amount).
   */
  amountRaw: bigint | null;
}

/**
 * One real on-chain transaction for a watched address, read live
 * from the chain's Blockscout instance.
 */
export interface LiveTx {
  hash: string;
  chain: ChainId;
  /** ISO-8601 block timestamp. */
  timestampIso: string;
  from: string;
  /** Null for contract-creation transactions. */
  to: string | null;
  /**
   * Whether the explorer flags `to` as a contract (`is_contract`).
   * Null when the explorer did not say — the Scan cross-link treats
   * unknown as "no button", never a guess.
   */
  toIsContract: boolean | null;
  /** Newly created contract address for creation txs, else null. */
  createdContract: string | null;
  /** Direction relative to the watched wallet. */
  direction: 'in' | 'out' | 'self';
  kind: LiveTxKind;
  /** Raw method name from the explorer (e.g. "swapExactETHForTokens"), null for plain transfers. */
  method: string | null;
  /** Native value in wei. */
  valueWei: bigint;
  status: 'success' | 'failed' | 'pending';
  /** Token symbols seen in the tx's token transfers (may be empty). */
  tokenSymbols: string[];
  /** Real token movements inside this tx (may be empty). */
  tokenTransfers: LiveTokenTransfer[];
  /**
   * The explorer says this tx contains a token transfer
   * (`transaction_types` includes `token_transfer`), so an empty
   * `tokenTransfers` means enrichment missed it — not that
   * nothing moved.
   */
  hasTokenTransfer: boolean;
  /**
   * Token movement exists (`hasTokenTransfer`) but its amount
   * could not be loaded (enrichment fetch failed or the transfer
   * fell outside the fetched pages). The UI must say so instead
   * of rendering the genuinely-no-value "—".
   */
  tokenDataMissing: boolean;
  /** Approval details for approve/revoke kinds, else null. */
  approval: LiveApproval | null;
  /** Owning watched wallet (always set; badged in aggregated mode). */
  walletAddress: Address;
  walletLabel: string;
}

/* ------------------------- Alchemy (real data) --------------------- */

/** One ERC-20 balance read from Alchemy (connected wallet only). */
export interface AlchemyTokenBalance {
  contractAddress: string;
  symbol: string;
  name: string;
  decimals: number;
  balance: bigint;
  /** wagmi chain id the balance was read on. */
  chainId: number;
}


/* ------------------------------------------------------------------ */
/* Pillar 3 — Web3 Security                                            */
/* ------------------------------------------------------------------ */

export type RiskLevel = 'low' | 'medium' | 'high' | 'critical';

export interface TokenApproval {
  id: string;
  token: string;
  spender: string;
  spenderAddress: Address;
  chain: ChainId;
  /** "Unlimited" or a concrete amount, e.g. "10 BNB". */
  allowance: string;
  risk: RiskLevel;
  lastUsed: string; // ISO 8601
  /**
   * Aggregated mode only: which watched wallet holds this approval.
   * Absent in single-wallet mode (the approval belongs to the active
   * wallet by definition).
   */
  walletAddress?: Address;
  walletLabel?: string;
}

/* ------------------------------------------------------------------ */
/* Navigation                                                          */
/* ------------------------------------------------------------------ */

/** The five primary views of the app. */
export type View = 'overview' | 'crypto' | 'nft' | 'security' | 'activity';

/* ------------------------- Prepared transactions -------------------- */

/**
 * A transaction prepared for preview. Nothing here signs or broadcasts;
 * execution happens from the visitor's own wallet after they check the
 * details. gasEstimate null = could not be estimated (preview only).
 */
export interface PreparedTx {
  title: string;
  chain: ChainId;
  from: Address;
  to: Address;
  functionName: string;
  /** Display value, e.g. '0'. */
  value: string;
  gasEstimate: bigint | null;
  gasPriceWei: bigint;
  feeNative: string;
  feeUsd: string;
  calldata: string;
  note?: string;
  /** One-line copyable summary for the chat confirmation. */
  summary: string;
}
