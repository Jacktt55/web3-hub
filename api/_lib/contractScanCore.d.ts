/**
 * Types for api/_lib/contractScanCore.js — the shared contract
 * risk scan imported by the browser bundle (src/lib/live.ts).
 */
import type { ChainId, RiskLevel } from '../../src/types';

export interface GoPlusSecurity {
  isHoneypot: boolean | null;
  buyTax: number | null;
  sellTax: number | null;
  ownerAddress: string | null;
  canTakeBackOwnership: boolean | null;
  isOpenSource: boolean | null;
  isInDex: boolean | null;
  isMintable: boolean | null;
  cannotBuy: boolean | null;
  cannotSellAll: boolean | null;
  lockedLpPercent: number | null;
}

export interface LiveScanResult {
  verified: boolean;
  verificationUnknown: boolean;
  hasCode: boolean;
  score: number;
  risk: RiskLevel;
  flags: string[];
}

export interface ContractRiskResult {
  address: string;
  chain: ChainId;
  hasCode: boolean;
  verified: boolean;
  verificationUnknown: boolean;
  owner: string | null;
  goplus: GoPlusSecurity | null;
}

export interface ScanDeps {
  rpcCall: (chain: ChainId, method: string, params: unknown[]) => Promise<unknown>;
  fetchText: (url: string) => Promise<{ ok: boolean; status: number; text: string }>;
  fetchJson: (url: string) => Promise<unknown>;
}

export const SCAN_CHAIN_ID_NUMBERS: Partial<Record<ChainId, number>>;
export const SCAN_CHAINS: string[];

export function scanContractBase(
  address: string,
  chain: ChainId,
  deps: ScanDeps,
): Promise<LiveScanResult>;

export function parseGoPlusSecurity(
  json: unknown,
  address: string,
): GoPlusSecurity | null;

export function fetchGoPlusCore(
  chain: ChainId,
  address: string,
  deps: ScanDeps,
): Promise<GoPlusSecurity | null>;

export function fetchContractOwnerCore(
  chain: ChainId,
  address: string,
  deps: ScanDeps,
): Promise<string | null>;

export function scanContractCore(
  address: string,
  chain: ChainId,
  deps: ScanDeps,
): Promise<ContractRiskResult>;
