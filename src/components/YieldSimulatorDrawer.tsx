import { useEffect, useMemo, useState } from 'react';
import { Calculator } from 'lucide-react';
import { chainInfo } from '../data';
import { formatUsd } from '../lib/format';
import {
  DEPOSIT_PRESETS,
  HORIZONS,
  PRICE_CHANGE_MAX,
  PRICE_CHANGE_MIN,
  isStablePair,
  simulateYield,
  type HorizonKey,
} from '../lib/defiMath';
import type { YieldPool } from '../types';
import Badge from './ui/Badge';
import DetailDrawer from './layout/DetailDrawer';

interface YieldSimulatorDrawerProps {
  pool: YieldPool | null;
  open: boolean;
  onClose: () => void;
}

/**
 * Interactive yield + impermanent-loss simulator — slide-over drawer
 * pre-filled with the pool's live APY, chain, protocol and pair.
 * Pure client-side math (see src/lib/defiMath.ts); simulation only,
 * never a transaction.
 */
export default function YieldSimulatorDrawer({
  pool,
  open,
  onClose,
}: YieldSimulatorDrawerProps) {
  const [deposit, setDeposit] = useState('1000');
  const [horizon, setHorizon] = useState<HorizonKey>('30D');
  const [priceChange, setPriceChange] = useState(0);

  // Reset inputs whenever a different pool is opened.
  useEffect(() => {
    if (pool) {
      setDeposit('1000');
      setHorizon('30D');
      setPriceChange(0);
    }
  }, [pool?.id]);

  const isStable = pool ? isStablePair(pool.pair) : false;
  const isLp = pool?.category === 'lp';
  const horizonDays =
    HORIZONS.find((h) => h.key === horizon)?.days ?? 30;
  const depositNum = Number.parseFloat(deposit);
  const validDeposit = Number.isFinite(depositNum) && depositNum > 0;

  const result = useMemo(() => {
    if (!pool || !validDeposit) return null;
    return simulateYield({
      depositUsd: depositNum,
      apyPct: pool.apy,
      horizonDays,
      priceChangePct: isStable ? 0 : priceChange,
      isLp,
      isStable,
    });
  }, [pool, depositNum, validDeposit, horizonDays, priceChange, isLp, isStable]);

  const deltaPositive = (result?.deltaUsd ?? 0) >= 0;

  return (
    <DetailDrawer
      open={open}
      onClose={onClose}
      title={
        pool ? `Simulate — ${pool.protocol} · ${pool.pair}` : 'Simulate Pool'
      }
    >
      {!pool ? (
        <p className="text-sm text-muted">Pilih pool untuk disimulasi.</p>
      ) : (
        <div className="space-y-5 text-sm">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-bg px-2.5 py-1 text-[11px] font-medium text-slate-300">
              <i
                className="h-2 w-2 rounded-full"
                style={{ backgroundColor: chainInfo(pool.chain).color }}
              />
              {chainInfo(pool.chain).name}
            </span>
            <Badge variant="green">
              APY {pool.apy.toFixed(1)}% · live
            </Badge>
            <Badge variant="blue">{pool.category}</Badge>
            {isStable && (
              <Badge variant="green">
                Stablecoin Pair — Minimal IL
              </Badge>
            )}
          </div>

          {/* Deposit */}
          <div>
            <label
              htmlFor="sim-deposit"
              className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wide text-muted"
            >
              Initial Deposit (USD)
            </label>
            <div className="flex items-center gap-2">
              <span className="font-mono text-sm text-muted">$</span>
              <input
                id="sim-deposit"
                value={deposit}
                onChange={(e) =>
                  setDeposit(e.target.value.replace(/[^0-9.]/g, ''))
                }
                inputMode="decimal"
                aria-label="Initial deposit in USD"
                className="min-w-0 flex-1 rounded-lg border border-line bg-bg px-2.5 py-2 font-mono text-sm tabular-nums text-ink focus:border-accent focus:outline-none"
              />
            </div>
            <div className="mt-2 flex flex-wrap gap-2">
              {DEPOSIT_PRESETS.map((p) => (
                <button
                  key={p}
                  onClick={() => setDeposit(String(p))}
                  className={`rounded-lg border px-3 py-1.5 font-mono text-xs tabular-nums transition-colors ${
                    depositNum === p
                      ? 'border-accent bg-accent/15 text-white'
                      : 'border-line bg-bg text-slate-300 hover:border-accent/50 hover:text-white'
                  }`}
                >
                  ${p.toLocaleString('en-US')}
                </button>
              ))}
            </div>
          </div>

          {/* Horizon */}
          <div>
            <span className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wide text-muted">
              Time Horizon
            </span>
            <div className="flex gap-2" role="tablist" aria-label="Time horizon">
              {HORIZONS.map((h) => (
                <button
                  key={h.key}
                  role="tab"
                  aria-selected={horizon === h.key}
                  onClick={() => setHorizon(h.key)}
                  className={`flex-1 rounded-lg border px-2 py-2 font-mono text-xs font-semibold tabular-nums transition-colors ${
                    horizon === h.key
                      ? 'border-accent bg-accent/15 text-white'
                      : 'border-line bg-bg text-slate-300 hover:border-accent/50 hover:text-white'
                  }`}
                >
                  {h.label}
                </button>
              ))}
            </div>
          </div>

          {/* Price change slider */}
          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <label
                htmlFor="sim-price-change"
                className="text-[11px] font-semibold uppercase tracking-wide text-muted"
              >
                Simulated Token Price Change
              </label>
              <span className="font-mono text-sm font-bold tabular-nums text-white">
                {isStable ? '0% (locked)' : `${priceChange > 0 ? '+' : ''}${priceChange}%`}
              </span>
            </div>
            <input
              id="sim-price-change"
              type="range"
              min={PRICE_CHANGE_MIN}
              max={PRICE_CHANGE_MAX}
              value={isStable ? 0 : priceChange}
              disabled={isStable}
              onChange={(e) => setPriceChange(Number.parseInt(e.target.value, 10))}
              aria-label="Simulated token price change in percent"
              className="w-full accent-accent disabled:opacity-40"
            />
            <div className="flex justify-between font-mono text-[11px] tabular-nums text-faint">
              <span>{PRICE_CHANGE_MIN}%</span>
              <span>0%</span>
              <span>+{PRICE_CHANGE_MAX}%</span>
            </div>
            {isStable ? (
              <p className="mt-2 rounded-lg border border-profit/30 bg-profit/10 px-3 py-2 text-xs text-profit">
                Stablecoin Pair — Minimal IL: kedua sisi pair dipatok ke $1,
                jadi harga tidak bergerak dan impermanent loss ≈ 0.
              </p>
            ) : !isLp ? (
              <p className="mt-2 rounded-lg border border-line bg-bg px-3 py-2 text-xs text-muted">
                Pool single-asset ({pool.category}) — tidak ada AMM
                impermanent loss. Perubahan harga menggerakkan posisi dan
                HODL sama besar; selisihnya hanya dari yield.
              </p>
            ) : (
              <p className="mt-2 text-xs text-muted">
                Model AMM 50/50: perubahan harga relatif token pertama vs
                token kedua dalam pair.
              </p>
            )}
          </div>

          {/* Results */}
          {result && validDeposit ? (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-xl border border-line bg-bg p-4">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-muted">
                    Yield Earned
                  </p>
                  <p className="mt-1.5 font-mono text-lg font-bold tabular-nums text-profit">
                    {formatUsd(result.yieldCompoundedUsd)}
                  </p>
                  <p className="mt-0.5 font-mono text-xs tabular-nums text-muted">
                    compounded · simple {formatUsd(result.yieldSimpleUsd)}
                  </p>
                </div>
                <div className="rounded-xl border border-line bg-bg p-4">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-muted">
                    Impermanent Loss
                  </p>
                  <p
                    className={`mt-1.5 font-mono text-lg font-bold tabular-nums ${
                      result.ilUsd < -0.005 ? 'text-loss' : 'text-slate-300'
                    }`}
                  >
                    {result.ilUsd < -0.005
                      ? `−${formatUsd(Math.abs(result.ilUsd))}`
                      : '$0.00'}
                  </p>
                  <p className="mt-0.5 font-mono text-xs tabular-nums text-muted">
                    {(result.ilPct * 100).toFixed(2)}% vs HODL
                  </p>
                </div>
              </div>

              <div
                className={`rounded-xl border p-4 ${
                  deltaPositive
                    ? 'border-profit/40 bg-profit/10'
                    : 'border-loss/40 bg-loss/10'
                }`}
              >
                <p className="text-[11px] font-semibold uppercase tracking-wide text-muted">
                  Net Position vs Simply Holding (HODL)
                </p>
                <div className="mt-2 space-y-1 font-mono text-sm tabular-nums">
                  <p className="flex justify-between gap-3">
                    <span className="text-muted">Net position</span>
                    <b className="text-white">
                      {formatUsd(result.netValueUsd)}
                    </b>
                  </p>
                  <p className="flex justify-between gap-3">
                    <span className="text-muted">HODL value</span>
                    <b className="text-white">
                      {formatUsd(result.hodlValueUsd)}
                    </b>
                  </p>
                  <p className="flex justify-between gap-3 border-t border-line pt-2">
                    <span className="text-muted">Delta</span>
                    <b
                      className={
                        deltaPositive ? 'text-profit' : 'text-loss'
                      }
                    >
                      {deltaPositive ? '+' : '−'}
                      {formatUsd(Math.abs(result.deltaUsd))} (
                      {(result.deltaPct * 100).toFixed(2)}%)
                    </b>
                  </p>
                </div>
                <p className="mt-2 text-xs leading-relaxed text-muted">
                  {deltaPositive
                    ? 'Yield menutupi impermanent loss — posisi LP unggul atas HODL pada skenario ini.'
                    : 'Impermanent loss lebih besar dari yield — HODL lebih untung pada skenario ini.'}
                </p>
              </div>
            </div>
          ) : (
            <p className="text-xs text-muted">
              Masukkan deposit yang valid untuk melihat simulasi.
            </p>
          )}

          <p className="flex items-start gap-2 text-xs leading-relaxed text-faint">
            <Calculator className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            Simulasi saja, bukan saran finansial. APY berubah sewaktu-waktu,
            dan IL dihitung dengan rumus constant-product standar — pool
            nyata bisa memakai kurva berbeda.
          </p>
        </div>
      )}
    </DetailDrawer>
  );
}
