import { useId, useMemo, useRef, useState } from 'react';
import { formatDateTime, formatPct } from '../lib/format';
import { smoothPath, type SvgPt } from '../lib/series';
import type { ChartRange } from '../lib/tokenChart';
import { useTokenChart } from '../hooks/useTokenChart';
import SegmentedControl from './ui/SegmentedControl';
import Badge from './ui/Badge';
import { useLanguage } from '../i18n/useLanguage';

const W = 480;
const H = 160;
const PAD = 6;

const RANGE_OPTIONS: { id: ChartRange; label: string }[] = [
  { id: '24H', label: '24H' },
  { id: '7D', label: '7D' },
  { id: '30D', label: '30D' },
];

interface TokenPriceChartProps {
  /** DefiLlama coin key (`coingecko:ethereum` or `{chain}:{contract}`). */
  coinKey: string | null;
  range: ChartRange;
  onRangeChange: (range: ChartRange) => void;
  /** Live unit price in USD (undefined while prices load). */
  currentPrice?: number;
  /** Live 24h change in percent. */
  change24h?: number;
  /** Format a USD price in the active Settings currency. */
  formatPrice: (valueUsd: number) => string;
  symbol: string;
}

/**
 * Interactive SVG area chart with pointer/touch scrubbing: hovering
 * (or dragging a finger) draws a vertical crosshair and a floating
 * readout with the exact timestamp and historical price at that
 * point. Live data comes from DefiLlama; the fallback curve is the
 * deterministic illustrative series anchored on the live price —
 * and the badge above the chart always says which one it is.
 */
export default function TokenPriceChart({
  coinKey,
  range,
  onRangeChange,
  currentPrice,
  change24h,
  formatPrice,
  symbol,
}: TokenPriceChartProps) {
  const { t } = useLanguage();
  const gid = useId();
  const wrapRef = useRef<HTMLDivElement>(null);
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  // Fetched here so the parent can remount this component per coin +
  // range (key) — the initial state is 'loading' and the effect only
  // resolves asynchronously, with no synchronous setState in it.
  const { points, status } = useTokenChart(
    coinKey,
    range,
    currentPrice,
    change24h,
  );

  const geom = useMemo(() => {
    if (points.length < 2) return null;
    const values = points.map((p) => p.price);
    const min = Math.min(...values);
    const max = Math.max(...values);
    const span = max - min > 0 ? max - min : 1;
    const pts: SvgPt[] = values.map((v, i) => ({
      x: PAD + (i / (values.length - 1)) * (W - PAD * 2),
      y: PAD + (1 - (v - min) / span) * (H - PAD * 2 - 10) + 5,
    }));
    const first = values[0];
    const last = values[values.length - 1];
    const delta = first !== 0 ? ((last - first) / first) * 100 : 0;
    return {
      line: smoothPath(pts),
      area: `${smoothPath(pts)} L ${pts[pts.length - 1].x.toFixed(2)},${H} L ${pts[0].x.toFixed(2)},${H} Z`,
      pts,
      min,
      max,
      delta,
      color: delta >= 0 ? 'var(--color-profit)' : 'var(--color-loss)',
    };
  }, [points]);

  function handlePointer(e: React.PointerEvent<HTMLDivElement>): void {
    const el = wrapRef.current;
    if (!el || points.length < 2) return;
    const rect = el.getBoundingClientRect();
    const ratio = (e.clientX - rect.left) / rect.width;
    const idx = Math.round(
      Math.min(1, Math.max(0, ratio)) * (points.length - 1),
    );
    setHoverIdx(idx);
  }

  const hovered =
    hoverIdx !== null && geom ? { point: points[hoverIdx], pt: geom.pts[hoverIdx] } : null;
  // Readout sits above the chart, clamped so it never leaves the card.
  const readoutLeft =
    hovered !== null
      ? `clamp(72px, ${((hovered.pt.x / W) * 100).toFixed(1)}%, calc(100% - 72px))`
      : undefined;

  return (
    <div>
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <SegmentedControl
          options={RANGE_OPTIONS}
          value={range}
          onChange={onRangeChange}
          ariaLabel={t('misc.chart.timeframeAria')}
        />
        {status === 'live' ? (
          <Badge variant="blue">{t('misc.chart.liveHistory')}</Badge>
        ) : status === 'fallback' ? (
          <span title={t('misc.chart.illustrativeTitle')}>
            <Badge variant="amber">{t('misc.chart.illustrativeTrend')}</Badge>
          </span>
        ) : status === 'loading' ? (
          <Badge variant="blue">{t('misc.chart.loadingHistory')}</Badge>
        ) : (
          <Badge variant="amber">{t('misc.chart.noHistory')}</Badge>
        )}
      </div>

      {status === 'loading' ? (
        <div
          className="skeleton-shimmer h-[160px] w-full rounded-lg"
          aria-label={t('misc.chart.loadingPriceHistory')}
        />
      ) : status === 'empty' || !geom ? (
        <p className="flex h-[160px] items-center justify-center rounded-lg border border-line bg-bg px-4 text-center text-sm text-muted">
          {t('misc.chart.historyUnavailable')}
        </p>
      ) : (
        <div
          ref={wrapRef}
          className="relative touch-pan-y select-none"
          onPointerMove={handlePointer}
          onPointerDown={handlePointer}
          onPointerLeave={() => setHoverIdx(null)}
          role="img"
          aria-label={`${t('misc.chart.chartAria', {
            symbol,
            delta: formatPct(geom.delta),
            range,
          })}${status === 'fallback' ? t('misc.chart.illustrativeSuffix') : ''}`}
        >
          {hovered && (
            <div
              className="pointer-events-none absolute -top-1 z-10 -translate-x-1/2 rounded-lg border border-line bg-bg px-2.5 py-1.5 text-center shadow-lg"
              style={{ left: readoutLeft }}
            >
              <p className="whitespace-nowrap font-mono text-xs font-semibold tabular-nums text-ink">
                {formatPrice(hovered.point.price)}
              </p>
              <p className="whitespace-nowrap text-[10px] text-muted">
                {formatDateTime(new Date(hovered.point.timestamp).toISOString())}
              </p>
            </div>
          )}
          <svg
            viewBox={`0 0 ${W} ${H}`}
            className="mt-12 h-[160px] w-full cursor-crosshair"
            preserveAspectRatio="none"
          >
            <defs>
              <linearGradient id={gid} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={geom.color} stopOpacity="0.28" />
                <stop offset="100%" stopColor={geom.color} stopOpacity="0" />
              </linearGradient>
            </defs>
            <path d={geom.area} fill={`url(#${gid})`} />
            <path
              d={geom.line}
              fill="none"
              stroke={geom.color}
              strokeWidth="2"
              strokeLinejoin="round"
              strokeLinecap="round"
            />
            {hovered && (
              <>
                <line
                  x1={hovered.pt.x}
                  y1={0}
                  x2={hovered.pt.x}
                  y2={H}
                  stroke="var(--color-ink)"
                  strokeOpacity="0.35"
                  strokeWidth="1"
                  strokeDasharray="3 3"
                />
                <circle
                  cx={hovered.pt.x}
                  cy={hovered.pt.y}
                  r="4"
                  fill={geom.color}
                  stroke="var(--color-ink)"
                  strokeWidth="1.5"
                />
              </>
            )}
            <circle
              cx={geom.pts[geom.pts.length - 1].x}
              cy={geom.pts[geom.pts.length - 1].y}
              r="3"
              fill={geom.color}
            />
          </svg>
          <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px] text-muted">
            <span>
              {formatPct(geom.delta)} · {range}
            </span>
            <span className="font-mono tabular-nums">
              {t('misc.chart.lowHigh', {
                low: formatPrice(geom.min),
                high: formatPrice(geom.max),
              })}
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
