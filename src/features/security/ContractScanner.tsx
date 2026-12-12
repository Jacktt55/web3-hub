import { useCallback, useEffect, useRef, useState } from 'react';
import { ScanLine, ShieldAlert, ShieldCheck } from 'lucide-react';
import { CHAINS } from '../../data';
import { scanContractRisk } from '../../lib/live';
import type { ContractRiskResult } from '../../lib/live';
import { shortenAddress } from '../../lib/format';
import { SCANNABLE_CHAINS, type ScanRequest } from '../../lib/scanContract';
import type { ChainId } from '../../types';
import Badge from '../../components/ui/Badge';
import {
  AddressLabelBadge,
  AddressLabelButton,
} from '../../components/ui/AddressLabel';
import SkeletonCard from '../../components/ui/SkeletonCard';

const SAMPLES: { label: string; chain: ChainId; address: string }[] = [
  {
    label: 'USDT · BSC',
    chain: 'bsc',
    address: '0x55d398326f99059fF775485246999027B3197955',
  },
  {
    label: 'USDC · Ethereum',
    chain: 'ethereum',
    address: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48',
  },
  {
    label: 'WBNB · BSC',
    chain: 'bsc',
    address: '0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c',
  },
];

type Tone = 'green' | 'red' | 'amber' | 'grey';

const TONE_TEXT: Record<Tone, string> = {
  green: 'text-profit',
  red: 'text-loss',
  amber: 'text-amber',
  grey: 'text-muted',
};

const TONE_DOT: Record<Tone, string> = {
  green: 'bg-profit',
  red: 'bg-loss',
  amber: 'bg-amber',
  grey: 'bg-slate-500',
};

function RiskPill({
  label,
  value,
  tone,
  hint,
}: {
  label: string;
  value: string;
  tone: Tone;
  hint?: string;
}) {
  return (
    <div className="rounded-lg border border-line bg-bg p-3.5">
      <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted">
        <i className={`h-2 w-2 rounded-full ${TONE_DOT[tone]}`} />
        {label}
      </p>
      <p className={`mt-1.5 text-sm font-bold ${TONE_TEXT[tone]}`}>{value}</p>
      {hint && <p className="mt-0.5 text-xs leading-relaxed text-muted">{hint}</p>}
    </div>
  );
}

function taxTone(tax: number | null): Tone {
  if (tax === null) return 'grey';
  if (tax <= 5) return 'green';
  if (tax <= 10) return 'amber';
  return 'red';
}

type ScanOutcome =
  | { kind: 'risk'; result: ContractRiskResult }
  | { kind: 'none' };

/**
 * Token / contract risk checker.
 * Live: bytecode + Sourcify verification (RPC) + owner() call, plus
 * GoPlus token_security (honeypot, buy/sell tax, DEX presence,
 * locked-holder share). A pill that cannot be verified shows
 * "Unknown" — never a guessed green/red.
 */
export default function ContractScanner({
  scanRequest = null,
  onScanRequestConsumed,
}: {
  /**
   * Pending cross-link scan (Scan button on a Holdings / Token
   * Portfolio / Activity row). When set, the form pre-fills and the
   * live scan runs immediately — no second click.
   */
  scanRequest?: ScanRequest | null;
  /** Called once the request has been picked up, so it fires once. */
  onScanRequestConsumed?: () => void;
} = {}) {
  const [input, setInput] = useState('');
  const [chain, setChain] = useState<ChainId>('bsc');
  const [error, setError] = useState('');
  const [scanning, setScanning] = useState(false);
  const [outcome, setOutcome] = useState<ScanOutcome | null>(null);
  /** Sequence guard: a slower earlier scan never overwrites a newer one. */
  const scanSeqRef = useRef(0);

  const scan = useCallback(
    async (addressInput?: string, chainInput?: ChainId): Promise<void> => {
      const address = (addressInput ?? input).trim();
      const targetChain = chainInput ?? chain;
      if (!/^0x[0-9a-fA-F]{40}$/.test(address)) {
        setError('Invalid address — must be 0x followed by 40 hex characters.');
        setOutcome(null);
        return;
      }
      const seq = ++scanSeqRef.current;
      setError('');
      // Clear the previous result up front so a stale scan is never
      // shown as the current one while the new scan runs.
      setOutcome(null);
      setScanning(true);
      try {
        const result = await scanContractRisk(address, targetChain);
        if (scanSeqRef.current !== seq) return;
        setOutcome(
          result.hasCode ? { kind: 'risk', result } : { kind: 'none' },
        );
      } catch {
        if (scanSeqRef.current !== seq) return;
        setError('Live check failed — RPC / API not responding.');
        setOutcome(null);
      } finally {
        if (scanSeqRef.current === seq) setScanning(false);
      }
    },
    [input, chain],
  );

  /**
   * Cross-link entry: pre-fill address + chain and scan at once.
   * The nonce guard makes repeated clicks (same or different
   * address) re-trigger exactly once each; consuming the request
   * stops a later manual visit to this tab from re-scanning it.
   */
  const handledNonceRef = useRef(0);
  useEffect(() => {
    if (!scanRequest || scanRequest.nonce === handledNonceRef.current) {
      return;
    }
    handledNonceRef.current = scanRequest.nonce;
    setInput(scanRequest.address);
    setChain(scanRequest.chain);
    void scan(scanRequest.address, scanRequest.chain);
    onScanRequestConsumed?.();
  }, [scanRequest, scan, onScanRequestConsumed]);

  const result = outcome?.kind === 'risk' ? outcome.result : null;
  const gp = result?.goplus ?? null;
  const zeroAddress = '0x0000000000000000000000000000000000000000';
  const owner = result?.owner ?? gp?.ownerAddress ?? null;
  const ownerRenounced =
    owner !== null && owner.toLowerCase() === zeroAddress;

  return (
    <section className="rounded-xl border border-line bg-surface p-6">
      <div className="mb-1 flex items-center gap-2.5">
        <ScanLine className="h-5 w-5 text-accent-2" />
        <h2 className="text-lg font-bold text-white">Contract Risk Checker</h2>
      </div>
      <p className="mb-4 text-sm text-muted">
        Paste a contract address to check honeypot risk, buy/sell tax, liquidity, and ownership — live via RPC, Sourcify, and GoPlus.
      </p>

      <div className="flex flex-col gap-2.5 sm:flex-row">
        <select
          value={chain}
          onChange={(e) => setChain(e.target.value as ChainId)}
          aria-label="Chain"
          className="rounded-lg border border-line bg-bg px-3 py-2.5 text-sm text-ink focus:border-accent focus:outline-none"
        >
          {CHAINS.filter((c) => SCANNABLE_CHAINS.includes(c.id)).map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') void scan();
          }}
          type="text"
          spellCheck={false}
          placeholder="0x…"
          aria-label="Contract address"
          className="min-w-0 flex-1 rounded-lg border border-line bg-bg px-3.5 py-2.5 font-mono text-sm text-ink placeholder:text-muted focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/25"
        />
        <button
          onClick={() => void scan()}
          disabled={scanning}
          className="rounded-lg bg-accent px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:brightness-110 disabled:cursor-wait disabled:opacity-60"
        >
          {scanning ? 'Scanning…' : 'Scan'}
        </button>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <span className="text-xs text-muted">Examples:</span>
        {SAMPLES.map((s) => (
          <button
            key={s.label}
            onClick={() => {
              setInput(s.address);
              setChain(s.chain);
              void scan(s.address, s.chain);
            }}
            disabled={scanning}
            className="rounded-full border border-line bg-bg px-3 py-1.5 font-mono text-xs text-accent transition-colors hover:border-accent hover:text-white disabled:opacity-60"
          >
            {s.label}
          </button>
        ))}
      </div>
      {error !== '' && <p className="mt-2 text-sm text-loss">{error}</p>}

      {scanning && (
        <div className="mt-5">
          <SkeletonCard lines={3} />
        </div>
      )}

      {result && (
        <div className="mt-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="flex min-w-0 flex-wrap items-center gap-2">
              <p className="font-mono text-sm font-semibold break-all text-white">
                {result.address}
              </p>
              <AddressLabelBadge address={result.address} />
              <AddressLabelButton address={result.address} />
            </span>
            <Badge variant={result.verified ? 'green' : 'amber'}>
              {result.verified
                ? 'Source verified · Sourcify'
                : result.verificationUnknown
                  ? 'Verification unknown · Sourcify unreachable'
                  : 'Source not verified'}
            </Badge>
          </div>

          <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
            <RiskPill
              label="Honeypot"
              value={
                gp?.isHoneypot === true
                  ? 'Honeypot detected'
                  : gp?.isHoneypot === false
                    ? 'Not a honeypot'
                    : 'Unknown'
              }
              tone={
                gp?.isHoneypot === true
                  ? 'red'
                  : gp?.isHoneypot === false
                    ? 'green'
                    : 'grey'
              }
              hint={
                gp?.cannotBuy === true
                  ? 'This token cannot be bought.'
                  : gp?.cannotSellAll === true
                    ? 'Not all tokens can be sold.'
                    : 'Data: GoPlus'
              }
            />
            <RiskPill
              label="Buy Tax"
              value={
                gp?.buyTax !== null && gp?.buyTax !== undefined
                  ? `${gp.buyTax}%`
                  : 'Unknown'
              }
              tone={taxTone(gp?.buyTax ?? null)}
              hint="Tax when buying the token."
            />
            <RiskPill
              label="Sell Tax"
              value={
                gp?.sellTax !== null && gp?.sellTax !== undefined
                  ? `${gp.sellTax}%`
                  : 'Unknown'
              }
              tone={taxTone(gp?.sellTax ?? null)}
              hint="Tax when selling the token."
            />
            <RiskPill
              label="Liquidity"
              value={
                gp === null
                  ? 'Unknown'
                  : gp.lockedLpPercent !== null && gp.lockedLpPercent > 0
                    ? `Locked ${gp.lockedLpPercent.toFixed(1)}%`
                    : gp.isInDex === true
                      ? 'On a DEX, lock not verified'
                      : 'Not on a DEX'
              }
              tone={
                gp === null
                  ? 'grey'
                  : gp.lockedLpPercent !== null && gp.lockedLpPercent > 0
                    ? 'green'
                    : gp.isInDex === true
                      ? 'amber'
                      : 'red'
              }
              hint="Share of top holders that is locked (GoPlus)."
            />
            <RiskPill
              label="Ownership"
              value={
                ownerRenounced
                  ? 'Renounced'
                  : gp?.canTakeBackOwnership === true
                    ? 'Owner can take back control'
                    : owner !== null
                      ? `Owner active`
                      : 'Unknown'
              }
              tone={
                ownerRenounced
                  ? 'green'
                  : gp?.canTakeBackOwnership === true
                    ? 'red'
                    : owner !== null
                      ? 'amber'
                      : 'grey'
              }
              hint={
                ownerRenounced
                  ? 'Owner = 0x000…000, cannot be changed again.'
                  : owner !== null
                    ? `Owner: ${shortenAddress(owner)}`
                    : 'owner() did not respond (not Ownable?).'
              }
            />
            <RiskPill
              label="Source Code"
              value={
                result.verified
                  ? 'Verified'
                  : result.verificationUnknown
                    ? 'Unknown'
                    : 'Not verified'
              }
              tone={
                result.verified
                  ? 'green'
                  : result.verificationUnknown
                    ? 'amber'
                    : 'red'
              }
              hint="Source verification on Sourcify v2."
            />
          </div>

          {gp === null && (
            <p className="rounded-lg border border-line bg-bg p-3 text-xs leading-relaxed text-muted">
              GoPlus is not responding right now — the honeypot, tax, and liquidity pills show "Unknown". The bytecode, verification, and owner() checks above are still live from RPC.
            </p>
          )}
          <p className="flex items-start gap-2 text-xs leading-relaxed text-muted">
            {result.verified ? (
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-profit" />
            ) : (
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-loss" />
            )}
            The risk score is computed from bytecode + verification; a honeypot cannot be proven 100% from static data — always check for yourself before interacting with a new token.
          </p>
        </div>
      )}

      {outcome?.kind === 'none' && (
        <div className="mt-5 rounded-lg border border-amber/30 bg-amber/10 p-4 text-sm text-amber">
          This address is not a contract (EOA or not deployed yet) — there is no bytecode at this address.
        </div>
      )}
    </section>
  );
}
