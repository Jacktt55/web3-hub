/**
 * Types for api/_lib/historyCore.js — the shared Activity/NFT
 * core imported by the browser bundle. Serialized shapes mirror
 * src/types LiveTx/LiveNft with bigint amounts as decimal
 * strings; src/lib/apiClient.ts revives them.
 */
import type { Address, ChainId, LiveNft, LiveTxKind } from '../../src/types';

export interface WalletRef {
  address: Address;
  label: string;
}

export interface ChainFetchError {
  chain: ChainId;
  message: string;
}

export interface SerializedTokenTransfer {
  contractAddress: string;
  symbol: string | null;
  name: string | null;
  tokenType: string | null;
  decimals: number | null;
  amountRaw: string;
  tokenId: string | null;
  direction: 'in' | 'out' | 'self';
}

export interface SerializedApproval {
  contractAddress: string;
  symbol: string | null;
  decimals: number | null;
  amountRaw: string | null;
}

export interface SerializedTx {
  hash: string;
  chain: ChainId;
  timestampIso: string;
  from: string;
  to: string | null;
  toIsContract: boolean | null;
  createdContract: string | null;
  direction: 'in' | 'out' | 'self';
  kind: LiveTxKind;
  method: string | null;
  valueWei: string;
  status: 'success' | 'failed' | 'pending';
  tokenSymbols: string[];
  tokenTransfers: SerializedTokenTransfer[];
  hasTokenTransfer: boolean;
  tokenDataMissing: boolean;
  approval: SerializedApproval | null;
  walletAddress: Address;
  walletLabel: string;
}

export interface SerializedActivityResult {
  txs: SerializedTx[];
  errors: ChainFetchError[];
  unavailable: ChainId[];
  enrichmentIncomplete: ChainId[];
  source?: string;
}

export interface SerializedNftResult {
  nfts: LiveNft[];
  totalFetched: number;
  errors: ChainFetchError[];
  unavailable: ChainId[];
  source?: string;
}

export interface LegsResult {
  byHash: Map<string, SerializedTokenTransfer[]>;
  complete: boolean;
}

export interface HistoryDeps {
  fetchJson: (url: string) => Promise<unknown>;
  fetchJsonPrimary?: (url: string) => Promise<unknown>;
  fetchLegs?: (
    chain: ChainId,
    wallet: WalletRef,
    oldestTxIso: string | null,
  ) => Promise<LegsResult>;
  fetchTokenInfo?: (
    chain: ChainId,
    contractAddress: string,
  ) => Promise<{ symbol: string | null; decimals: number | null }>;
  fetchChainNfts?: (
    chain: ChainId,
    wallet: WalletRef,
    deps: HistoryDeps,
  ) => Promise<LiveNft[]>;
  /** Progressive render: merged-so-far activity as chains land. */
  onActivityPartial?: (partial: SerializedActivityResult) => void;
  /** Progressive render: merged-so-far NFTs as chains land. */
  onNftPartial?: (partial: SerializedNftResult) => void;
}

export const BLOCKSCOUT_HOSTS: Partial<Record<ChainId, string>>;
export const HISTORY_CHAINS: readonly ChainId[];
export const ALCHEMY_NETWORKS: Partial<Record<ChainId, string>>;
export function blockscoutHost(chain: ChainId): string | null;

export interface DecodedParam {
  name?: unknown;
  type?: unknown;
  value?: unknown;
}

export function classifyTxKind(
  method: string | null,
  valueWei: bigint,
  to: string | null,
  decodedParams?: readonly DecodedParam[] | null,
  txTypes?: readonly string[] | null,
): LiveTxKind;

export function fetchChainTxsCore(
  chain: ChainId,
  wallet: WalletRef,
  deps: HistoryDeps,
): Promise<{ txs: SerializedTx[]; enrichmentComplete: boolean }>;

export function mergeActivityResults(
  results: readonly SerializedActivityResult[],
): SerializedActivityResult;

export function fetchWalletActivityCore(
  wallets: readonly WalletRef[],
  deps: HistoryDeps,
): Promise<SerializedActivityResult>;

export function fetchChainNftsCore(
  chain: ChainId,
  wallet: WalletRef,
  deps: HistoryDeps,
): Promise<LiveNft[]>;

export function mergeNftResults(
  results: readonly SerializedNftResult[],
): SerializedNftResult;

export function fetchWalletNftsCore(
  wallets: readonly WalletRef[],
  isAggregated: boolean,
  deps: HistoryDeps,
): Promise<SerializedNftResult>;
