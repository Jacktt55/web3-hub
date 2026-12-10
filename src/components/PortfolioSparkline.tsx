import { useId, useMemo, useState } from 'react';
import { formatPct } from '../lib/format';

type Range = '24H' | '7D' | '30D' | 'ALL';

const RANGES: readonly Range[] = ['24H', '7D', '30D', 'ALL'];

/** Points per range — denser for longer ranges. */
const RANGE_POINTS: Record<Range, number> = {
  '24H': 25,
  '7D': 29,
  '30D': 31,
  ALL: 37,
};

/**
 * Drift vs the live 24h change. Only 24H is a real read: the app has
 * no price-history endpoint (DefiLlama returns current price + 24h
 * change only), so longer ranges extrapolate the same live move with
 * a wider deterministic wobble — illustrative, not fetched history.
 * The toggle group carries a tooltip saying so.
 */
const RANGE_DRIFT: Record<Range, number> = {
  '24H': 1,
  '7D': 2.4,
  '30D': 5,
  ALL: 9,
};

/** Wobble amplitude as % of total, per range. */
const RANGE_WOBBLE: Record<Range, number> = {
  '24H': 0.35,
  '7D': 0.8,
  '30D': 1.6,
  ALL: 2.6,
};

/** Deterministic PRNG (mulberry32) — same total always draws the same curve. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Smooth series anchored exactly at both ends: first point =
 * total implied by the drift, last point = current total. The wobble
 * is a sum of sines under a sin(πt) envelope, so it fades to zero at
 * both anchors — the 24H delta readout is exactly the live change.
 */
function buildSeries(
  total: number,
  changePct: number,
  range: Range,
): number[] {
  const n = RANGE_POINTS[range];
  const drift = changePct * RANGE_DRIFT[range];
  const start = total / (1 + drift / 100);
  const rand = mulberry32(Math.round(total * 100) + range.length * 7919);
  const p1 = rand() * Math.PI * 2;
  const p2 = rand() * Math.PI * 2;
  const f1 = 1 + Math.floor(rand() * 2);
  const f2 = 3 + Math.floor(rand() * 2);
  const amp = (RANGE_WOBBLE[range] / 100) * total;
  const pts: number[] = [];
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    // Smoothstep base from start to total.
    const base = start + (total - start) * (t * t * (3 - 2 * t));
    const wobble =
      (Math.sin(t * f1 * Math.PI + p1) * 0.7 +
        Math.sin(t * f2 * Math.PI + p2) * 0.3) *
      Math.sin(t * Math.PI) *
      amp;
    pts.push(base + wobble);
  }
  pts[n - 1] = total;
  return pts;
}

interface Pt {
  x: number;
  y: number;
}

/** Catmull-Rom → cubic bezier smoothing for the polyline. */
function smoothPath(pts: Pt[]): string {
  if (pts.length < 2) return '';
  let d = `M ${pts[0].x.toFixed(2)},${pts[0].y.toFixed(2)}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[Math.min(pts.length - 1, i + 2)];
    const c1x = p1.x + (p2.x - p0.x) / 6;
    const c1y = p1.y + (p2.y - p0.y) / 6;
    const c2x = p2.x - (p3.x - p1.x) / 6;
    const c2y = p2.y - (p3.y - p1.y) / 6;
    d += ` C ${c1x.toFixed(2)},${c1y.toFixed(2)} ${c2x.toFixed(2)},${c2y.toFixed(2)} ${p2.x.toFixed(2)},${p2.y.toFixed(2)}`;
  }
  return d;
}

interface PortfolioSparklineProps {
  /** Current portfolio total (USD). */
  total: number;
  /** Live 24h change in percent — the only real history anchor. */
  changePct: number;
}

/**
 * Lightweight custom SVG sparkline (no chart library): gradient
 * fill under a smoothed curve — emerald #10b981 for a positive
 * delta, red #ef4444 for negative — with JetBrains Mono pill
 * toggles (24H / 7D / 30D / ALL) that rebuild the curve and the
 * delta readout from the same live anchors.
 */
export default function PortfolioSparkline({
  total,
  changePct,
}: PortfolioSparklineProps) {
  const [range, setRange] = useState<Range>('24H');
  const gid = useId();

  const { line, area, delta, last, color } = useMemo(() => {
    const series = buildSeries(total, changePct, range);
    const first = series[0];
    const lastVal = series[series.length - 1];
    const d = first !== 0 ? ((lastVal - first) / first) * 100 : 0;
    const c = d >= 0 ? '#10b981' : '#ef4444';
    const W = 240;
    const H = 72;
    const PAD = 4;
    const min = Math.min(...series);
    const max = Math.max(...series);
    const span = max - min > 0 ? max - min : 1;
    const pts: Pt[] = series.map((v, i) => ({
      x: PAD + (i / (series.length - 1)) * (W - PAD * 2),
      y:
        PAD +
        (1 - (v - min) / span) * (H - PAD * 2 - 10) +
        5,
    }));
    const linePath = smoothPath(pts);
    const areaPath = `${linePath} L ${pts[pts.length - 1].x.toFixed(2)},${H} L ${pts[0].x.toFixed(2)},${H} Z`;
    return {
      line: linePath,
      area: areaPath,
      delta: d,
      last: pts[pts.length - 1],
      color: c,
    };
  }, [total, changePct, range]);

  return (
    <div className="w-full sm:w-[248px] sm:shrink-0">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-medium uppercase tracking-wide text-muted">
          Portfolio trend
        </span>
        <span
          className={`font-mono text-xs tabular-nums ${
            delta >= 0 ? 'text-profit' : 'text-loss'
          }`}
        >
          {formatPct(delta)} · {range}
        </span>
      </div>
      <svg
        viewBox="0 0 240 72"
        className="mt-1 h-[72px] w-full"
        role="img"
        aria-label={`Portfolio trend, ${formatPct(delta)} over ${range}`}
        preserveAspectRatio="none"
      >
        <defs>
          <linearGradient id={gid} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity="0.28" />
            <stop offset="100%" stopColor={color} stopOpacity="0" />
          </linearGradient>
        </defs>
        <path d={area} fill={`url(#${gid})`} />
        <path
          d={line}
          fill="none"
          stroke={color}
          strokeWidth="2"
          strokeLinejoin="round"
          strokeLinecap="round"
        />
        <circle cx={last.x} cy={last.y} r="3" fill={color} />
      </svg>
      <div
        className="mt-1.5 inline-flex gap-1 rounded-lg border border-line bg-surface p-1"
        role="tablist"
        aria-label="Sparkline timeframe"
        title="24H is read live from the portfolio change; 7D / 30D / ALL are illustrative extrapolations of the same live move — no history endpoint exists."
      >
        {RANGES.map((r) => {
          const active = r === range;
          return (
            <button
              key={r}
              role="tab"
              aria-selected={active}
              onClick={() => setRange(r)}
              className={`rounded-md px-2.5 py-1 font-mono text-[11px] font-medium transition-colors duration-150 ${
                active
                  ? 'bg-surface-2 text-white'
                  : 'text-muted hover:text-ink'
              }`}
            >
              {r}
            </button>
          );
        })}
      </div>
    </div>
  );
}
