import type { View } from '../types';

/**
 * Client-side view router — no external router dependency.
 * Views are plain state in App; this module is the single source of
 * truth for view ids, labels and descriptions.
 */
export interface ViewMeta {
  id: View;
  /** Sidebar label. */
  label: string;
  /** Short description shown in the topbar / page header. */
  description: string;
}

export const VIEWS: readonly ViewMeta[] = [
  {
    id: 'overview',
    label: 'Overview',
    description: 'Live market prices, cheapest gas, and top yields — public live data.',
  },
  {
    id: 'crypto',
    label: 'Crypto & DeFi',
    description: "Your wallet's native balances, gas tracker, and yield comparison.",
  },
  {
    id: 'nft',
    label: 'NFT Hub',
    description: 'Check any NFT via contract + token ID, and preview mint / event passes.',
  },
  {
    id: 'security',
    label: 'Security Scanner',
    description: "Scan contract risk and check your wallet's approvals.",
  },
  {
    id: 'activity',
    label: 'Activity',
    description: "Explorer links to view the active wallet address's history.",
  },
] as const;

export function getViewMeta(view: View): ViewMeta {
  return VIEWS.find((v) => v.id === view) ?? VIEWS[0];
}
