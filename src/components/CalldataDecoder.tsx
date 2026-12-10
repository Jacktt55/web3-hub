import { useState } from 'react';
import { encodeFunctionData, parseAbiItem, parseEther } from 'viem';
import {
  FileSearch,
  ShieldAlert,
  ShieldCheck,
  TriangleAlert,
} from 'lucide-react';
import { CHAINS } from '../data';
import { isAddress, shortenAddress } from '../lib/format';
import {
  MAX_UINT256,
  computeVerdict,
  decodeCalldata,
  decodeWithSignature,
  lookupSelectorOpenChain,
  type DecodedCall,
  type ReputationSummary,
  type VerdictResult,
} from '../lib/calldata';
import {
  APPROVAL_WATCHLIST,
  scanContractRisk,
  type ContractRiskResult,
} from '../lib/live';
import type { Address, ChainId } from '../types';
import Badge from './ui/Badge';
import SkeletonCard from './ui/SkeletonCard';

const EVM_CHAINS = CHAINS.filter((c) =>
  ['ethereum', 'bsc', 'base', 'arbitrum', 'polygon'].includes(c.id),
);

function toSummary(r: ContractRiskResult | null): ReputationSummary | null {
  if (!r) return null;
  return {
    hasCode: r.hasCode,
    verified: r.verified,
    honeypot: r.goplus?.isHoneypot ?? null,
    cannotSellAll: r.goplus?.cannotSellAll ?? null,
  };
}

function ReputationCard({
  label,
  address,
  risk,
}: {
  label: string;
  address: Address;
  risk: ContractRiskResult | null;
}) {
  const gp = risk?.goplus ?? null;
  const rows: { label: string; value: string; tone: 'green' | 'red' | 'amber' | 'grey' }[] = [
    {
      label: 'Kode',
      value:
        risk === null
          ? 'Tidak diketahui'
          : risk.hasCode
            ? 'Kontrak (ada bytecode)'
            : 'EOA — bukan kontrak',
      tone: risk === null ? 'grey' : risk.hasCode ? 'green' : 'amber',
    },
    {
      label: 'Source',
      value:
        risk === null
          ? 'Tidak diketahui'
          : risk.verified
            ? 'Terverifikasi · Sourcify'
            : 'Tidak terverifikasi',
      tone: risk === null ? 'grey' : risk.verified ? 'green' : 'red',
    },
    {
      label: 'Honeypot',
      value:
        gp?.isHoneypot === true
          ? 'Honeypot terdeteksi'
          : gp?.isHoneypot === false
            ? 'Bukan honeypot'
            : 'Tidak diketahui',
      tone:
        gp?.isHoneypot === true
          ? 'red'
          : gp?.isHoneypot === false
            ? 'green'
            : 'grey',
    },
    {
      label: 'Buy / Sell Tax',
      value:
        gp !== null && gp.buyTax !== null && gp.buyTax !== undefined
          ? `${gp.buyTax}% / ${gp.sellTax ?? '?'}%`
          : 'Tidak diketahui',
      tone:
        gp !== null && gp.buyTax !== null && gp.buyTax <= 5
          ? 'green'
          : gp !== null && gp.buyTax !== null
            ? 'amber'
            : 'grey',
    },
    {
      label: 'Owner',
      value:
        risk?.owner !== null && risk?.owner !== undefined
          ? shortenAddress(risk.owner, 6)
          : gp?.ownerAddress
            ? shortenAddress(gp.ownerAddress, 6)
            : 'Tidak diketahui',
      tone: 'grey',
    },
  ];
  const toneText = {
    green: 'text-profit',
    red: 'text-loss',
    amber: 'text-amber',
    grey: 'text-muted',
  } as const;
  return (
    <div className="rounded-xl border border-line bg-bg p-4">
      <p className="text-xs font-semibold uppercase tracking-wide text-muted">
        {label}
      </p>
      <p className="mt-1 break-all font-mono text-sm font-semibold text-white">
        {shortenAddress(address, 6)}
      </p>
      <dl className="mt-3 space-y-1.5">
        {rows.map((r) => (
          <div key={r.label} className="flex justify-between gap-3 text-sm">
            <dt className="text-muted">{r.label}</dt>
            <dd className={`font-medium ${toneText[r.tone]}`}>{r.value}</dd>
          </div>
        ))}
      </dl>
      {risk === null && (
        <p className="mt-2 text-xs text-muted">
          Pemeriksaan reputasi tidak menjawab (RPC / GoPlus / Sourcify) —
          verdict memakai data yang tersedia saja.
        </p>
      )}
    </div>
  );
}

/**
 * Pre-Flight Tx / Calldata Decoder — tempel alamat target + calldata
 * mentah, dan aplikasi menjelaskan fungsi apa yang dipanggil, argumen
 * berbahayanya, serta reputasi target dan spender — SEBELUM kamu
 * menandatangani apa pun. Semua decoding lokal (viem); hanya lookup
 * selector tak dikenal dan pemeriksaan reputasi yang memakai API publik.
 */
export default function CalldataDecoder() {
  const [to, setTo] = useState('');
  const [chain, setChain] = useState<ChainId>('ethereum');
  const [data, setData] = useState('');
  const [valueEth, setValueEth] = useState('');
  const [error, setError] = useState('');
  const [status, setStatus] = useState<'idle' | 'checking' | 'done'>('idle');
  const [decoded, setDecoded] = useState<DecodedCall | null>(null);
  const [targetRisk, setTargetRisk] = useState<ContractRiskResult | null>(
    null,
  );
  const [spenderRisk, setSpenderRisk] = useState<ContractRiskResult | null>(
    null,
  );
  const [verdict, setVerdict] = useState<VerdictResult | null>(null);

  const weth = APPROVAL_WATCHLIST.find((w) => w.token === 'WETH');
  const usdt = APPROVAL_WATCHLIST.find((w) => w.token === 'USDT');

  function sampleApprove(): void {
    if (!weth) return;
    setChain('ethereum');
    setTo(weth.tokenAddress);
    setValueEth('');
    setData(
      encodeFunctionData({
        abi: [
          parseAbiItem('function approve(address spender, uint256 amount)'),
        ],
        functionName: 'approve',
        args: [weth.spenderAddress as Address, MAX_UINT256],
      }),
    );
  }

  function sampleSetApprovalForAll(): void {
    if (!weth) return;
    setChain('ethereum');
    setTo(weth.tokenAddress);
    setValueEth('');
    setData(
      encodeFunctionData({
        abi: [
          parseAbiItem(
            'function setApprovalForAll(address operator, bool approved)',
          ),
        ],
        functionName: 'setApprovalForAll',
        args: [weth.spenderAddress as Address, true],
      }),
    );
  }

  function sampleTransfer(): void {
    if (!usdt) return;
    setChain('bsc');
    setTo(usdt.tokenAddress);
    setValueEth('');
    setData(
      encodeFunctionData({
        abi: [
          parseAbiItem('function transfer(address to, uint256 amount)'),
        ],
        functionName: 'transfer',
        args: [usdt.spenderAddress as Address, 10n * 10n ** 18n],
      }),
    );
  }

  async function runDecode(): Promise<void> {
    const target = to.trim();
    if (!isAddress(target)) {
      setError('Alamat target tidak valid — harus 0x diikuti 40 karakter hex.');
      return;
    }
    const calldata = data.trim() === '' ? '0x' : data.trim();
    if (!/^0x[0-9a-fA-F]*$/.test(calldata) || calldata.length % 2 !== 0) {
      setError('Calldata bukan hex yang valid (harus 0x + karakter hex genap).');
      return;
    }
    let valueWei = 0n;
    try {
      valueWei =
        valueEth.trim() === ''
          ? 0n
          : parseEther(valueEth.trim() as `${number}`);
    } catch {
      setError('Nilai native tidak valid — pakai angka desimal, mis. 0.01.');
      return;
    }
    setError('');
    setStatus('checking');
    setDecoded(null);
    setVerdict(null);

    let result = decodeCalldata(calldata);
    if (!result.known && result.selector) {
      const names = await lookupSelectorOpenChain(result.selector);
      if (names.length > 0) {
        for (const name of names) {
          const attempt = decodeWithSignature(name, calldata);
          if (attempt) {
            result = attempt;
            break;
          }
        }
        if (!result.known) result = { ...result, openchainNames: names };
      }
    }

    const subject = (result.spender ?? result.operator) as Address | undefined;
    const [targetResult, spenderResult] = await Promise.all([
      scanContractRisk(target, chain).catch(() => null),
      subject
        ? scanContractRisk(subject, chain).catch(() => null)
        : Promise.resolve(null),
    ]);

    setDecoded(result);
    setTargetRisk(targetResult);
    setSpenderRisk(spenderResult);
    setVerdict(
      computeVerdict(
        result,
        toSummary(targetResult),
        toSummary(spenderResult),
        valueWei,
      ),
    );
    setStatus('done');
  }

  const subjectAddress = decoded?.spender ?? decoded?.operator ?? null;
  const subjectLabel = decoded?.spender
    ? 'Spender'
    : decoded?.operator
      ? 'Operator'
      : null;

  const verdictStyle =
    verdict?.verdict === 'critical'
      ? 'border-loss/50 bg-loss/10 text-loss'
      : verdict?.verdict === 'caution'
        ? 'border-amber/50 bg-amber/10 text-amber'
        : 'border-profit/50 bg-profit/10 text-profit';

  return (
    <section className="rounded-2xl border border-line bg-surface p-6">
      <div className="mb-1 flex items-center gap-2.5">
        <FileSearch className="h-5 w-5 text-accent-2" />
        <h2 className="text-lg font-bold text-white">
          Pre-Flight Tx / Calldata Decoder
        </h2>
      </div>
      <p className="mb-4 text-sm text-muted">
        Tempel alamat target + calldata mentah sebelum kamu sign — aplikasi
        men-decode fungsinya, menandai parameter berbahaya (unlimited
        approval, setApprovalForAll), dan memeriksa reputasi target serta
        spender via Sourcify + GoPlus. Semua decoding lokal; tidak ada yang
        di-sign dari sini.
      </p>

      <div className="grid gap-2.5 md:grid-cols-[180px_1fr]">
        <select
          value={chain}
          onChange={(e) => setChain(e.target.value as ChainId)}
          aria-label="Chain"
          className="rounded-xl border border-line bg-bg px-3 py-2.5 text-sm text-ink focus:border-accent focus:outline-none"
        >
          {EVM_CHAINS.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        <input
          value={to}
          onChange={(e) => setTo(e.target.value)}
          type="text"
          spellCheck={false}
          placeholder="Target contract (to): 0x…"
          aria-label="Alamat kontrak target"
          className="min-w-0 rounded-xl border border-line bg-bg px-3.5 py-2.5 font-mono text-sm text-ink placeholder:text-muted focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/25"
        />
      </div>

      <div className="mt-2.5 grid gap-2.5 md:grid-cols-[180px_1fr]">
        <input
          value={valueEth}
          onChange={(e) =>
            setValueEth(e.target.value.replace(/[^0-9.]/g, ''))
          }
          type="text"
          inputMode="decimal"
          placeholder="Value (ETH): 0"
          aria-label="Nilai native dalam ETH"
          className="rounded-xl border border-line bg-bg px-3.5 py-2.5 font-mono text-sm tabular-nums text-ink placeholder:text-muted focus:border-accent focus:outline-none"
        />
        <textarea
          value={data}
          onChange={(e) => setData(e.target.value)}
          rows={3}
          spellCheck={false}
          placeholder="Raw calldata (data): 0x… — kosongkan untuk native transfer biasa"
          aria-label="Calldata mentah"
          className="min-w-0 resize-y rounded-xl border border-line bg-bg px-3.5 py-2.5 font-mono text-sm break-all text-ink placeholder:text-muted focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/25"
        />
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button
          onClick={() => void runDecode()}
          disabled={status === 'checking'}
          className="rounded-xl bg-accent px-5 py-2.5 text-sm font-semibold text-white shadow-lg shadow-accent/20 transition-colors hover:bg-blue-600 disabled:cursor-wait disabled:opacity-60"
        >
          {status === 'checking' ? 'Memeriksa…' : 'Decode & Periksa'}
        </button>
        <span className="text-xs text-muted">Contoh:</span>
        <button
          onClick={sampleApprove}
          disabled={status === 'checking'}
          className="rounded-full border border-line bg-bg px-3 py-1.5 font-mono text-xs text-accent transition-colors hover:border-accent hover:text-white disabled:opacity-60"
        >
          approve unlimited
        </button>
        <button
          onClick={sampleSetApprovalForAll}
          disabled={status === 'checking'}
          className="rounded-full border border-line bg-bg px-3 py-1.5 font-mono text-xs text-accent transition-colors hover:border-accent hover:text-white disabled:opacity-60"
        >
          setApprovalForAll
        </button>
        <button
          onClick={sampleTransfer}
          disabled={status === 'checking'}
          className="rounded-full border border-line bg-bg px-3 py-1.5 font-mono text-xs text-accent transition-colors hover:border-accent hover:text-white disabled:opacity-60"
        >
          transfer
        </button>
      </div>
      {error !== '' && <p className="mt-2 text-sm text-loss">{error}</p>}

      {status === 'checking' && (
        <div className="mt-5">
          <SkeletonCard lines={3} />
        </div>
      )}

      {status === 'done' && decoded && verdict && (
        <div className="mt-5 space-y-4">
          {/* Verdict banner */}
          <div className={`rounded-xl border p-4 ${verdictStyle}`}>
            <p className="flex items-center gap-2 text-base font-extrabold tracking-tight">
              {verdict.verdict === 'safe' ? (
                <ShieldCheck className="h-5 w-5 shrink-0" />
              ) : verdict.verdict === 'critical' ? (
                <ShieldAlert className="h-5 w-5 shrink-0" />
              ) : (
                <TriangleAlert className="h-5 w-5 shrink-0" />
              )}
              {verdict.title}
            </p>
            <ul className="mt-2 space-y-1 text-sm leading-relaxed text-slate-200">
              {verdict.reasons.map((r) => (
                <li key={r} className="flex gap-2">
                  <span aria-hidden>•</span>
                  <span>{r}</span>
                </li>
              ))}
            </ul>
          </div>

          {/* Decoded function */}
          <div className="rounded-xl border border-line bg-bg p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-mono text-sm font-bold text-white">
                {decoded.functionName ?? 'Fungsi tidak dikenal'}
              </p>
              <span className="flex gap-1.5">
                <Badge
                  variant={
                    decoded.source === 'builtin'
                      ? 'green'
                      : decoded.source === 'openchain'
                        ? 'blue'
                        : 'muted'
                  }
                >
                  {decoded.source === 'builtin'
                    ? 'Kamus lokal'
                    : decoded.source === 'openchain'
                      ? '4byte directory'
                      : 'Tidak dikenal'}
                </Badge>
                <Badge variant="muted">{decoded.selector || '—'}</Badge>
              </span>
            </div>
            {decoded.signature && (
              <p className="mt-1 break-all font-mono text-xs text-muted">
                {decoded.signature}
              </p>
            )}
            {decoded.openchainNames && decoded.openchainNames.length > 0 && (
              <p className="mt-2 text-xs text-muted">
                Kandidat dari 4byte directory:{' '}
                <span className="font-mono text-slate-300">
                  {decoded.openchainNames.join(' · ')}
                </span>{' '}
                — tidak ada yang cocok dengan calldata ini.
              </p>
            )}

            {decoded.args.length > 0 && (
              <dl className="mt-3 space-y-1.5">
                {decoded.args.map((a) => (
                  <div
                    key={`${a.name}-${a.type}`}
                    className={`flex flex-wrap items-baseline justify-between gap-2 rounded-lg px-3 py-2 text-sm ${
                      a.dangerous
                        ? 'border border-loss/40 bg-loss/10'
                        : 'bg-surface'
                    }`}
                  >
                    <dt className="text-muted">
                      {a.name}{' '}
                      <span className="font-mono text-xs">{a.type}</span>
                      {a.note && (
                        <span className="ml-2 font-semibold text-loss">
                          {a.note}
                        </span>
                      )}
                    </dt>
                    <dd
                      title={a.full ?? a.display}
                      className={`font-mono break-all ${
                        a.dangerous ? 'font-bold text-loss' : 'text-white'
                      }`}
                    >
                      {a.display}
                    </dd>
                  </div>
                ))}
              </dl>
            )}

            {decoded.innerCalls && decoded.innerCalls.length > 0 && (
              <div className="mt-3">
                <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-muted">
                  Panggilan di dalam multicall
                </p>
                <ul className="space-y-1">
                  {decoded.innerCalls.map((c) => (
                    <li
                      key={c.selector}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-surface px-3 py-2 font-mono text-xs"
                    >
                      <span className="text-white">
                        {c.name ?? 'tidak dikenal'}{' '}
                        <span className="text-muted">{c.selector}</span>
                      </span>
                      <span className="flex gap-1.5">
                        {c.risky && (
                          <Badge variant="amber">Approval</Badge>
                        )}
                        {c.unlimited && (
                          <Badge variant="red">Unlimited</Badge>
                        )}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          {/* Findings */}
          <div className="space-y-1.5">
            {decoded.findings.map((f) => (
              <p
                key={f.text}
                className={`rounded-xl border px-3.5 py-2.5 text-sm leading-relaxed ${
                  f.severity === 'critical'
                    ? 'border-loss/40 bg-loss/10 text-loss'
                    : f.severity === 'warning'
                      ? 'border-amber/40 bg-amber/10 text-amber'
                      : 'border-line bg-bg text-slate-300'
                }`}
              >
                {f.text}
              </p>
            ))}
          </div>

          {/* Reputation checks */}
          <div className="grid gap-3 md:grid-cols-2">
            <ReputationCard
              label="Target contract"
              address={to.trim() as Address}
              risk={targetRisk}
            />
            {subjectAddress && subjectLabel ? (
              <ReputationCard
                label={subjectLabel}
                address={subjectAddress}
                risk={spenderRisk}
              />
            ) : (
              <div className="rounded-xl border border-line bg-bg p-4">
                <p className="text-xs font-semibold uppercase tracking-wide text-muted">
                  Spender / Operator
                </p>
                <p className="mt-2 text-sm text-muted">
                  Fungsi ini tidak mengekstrak alamat spender / operator —
                  tidak ada pemeriksaan reputasi tambahan.
                </p>
              </div>
            )}
          </div>

          <p className="flex items-start gap-2 text-xs leading-relaxed text-muted">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber" />
            Decoder ini membaca dan menjelaskan — tidak menandatangani apa
            pun. Honeypot tidak bisa dibuktikan 100% dari data statis; selalu
            cek sendiri sebelum berinteraksi dengan kontrak baru.
          </p>
        </div>
      )}
    </section>
  );
}
