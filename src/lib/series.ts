/**
 * Shared SVG-series helpers — the deterministic "illustrative trend"
 * math and the Catmull-Rom smoothing used by both the portfolio
 * sparkline and the Token Quick Inspector's fallback chart.
 *
 * The deterministic series is anchored exactly at both ends: the
 * first point is the value implied by the drift, the last point is
 * the current value. The wobble is a sum of sines under a sin(πt)
 * envelope, so it fades to zero at both anchors — the 24H delta
 * readout is exactly the live change. It is ILLUSTRATIVE, never
 * fetched history: any UI that renders it must say so.
 */

export interface SvgPt {
  x: number;
  y: number;
}

/** Deterministic PRNG (mulberry32) — same inputs always draw the same curve. */
export function mulberry32(seed: number): () => number {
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
 * Smooth series from `current` backwards by `changePct * driftMultiplier`.
 *
 * @param current current value (last point, exact)
 * @param changePct live 24h change in percent
 * @param points number of points to generate (>= 2)
 * @param driftMultiplier how many times the 24h change the range spans
 * @param wobblePct wobble amplitude as % of the current value
 * @param seed deterministic seed — same seed, same curve
 */
export function buildDeterministicSeries(
  current: number,
  changePct: number,
  points: number,
  driftMultiplier: number,
  wobblePct: number,
  seed: number,
): number[] {
  const n = Math.max(2, points);
  const drift = changePct * driftMultiplier;
  const start = current / (1 + drift / 100);
  const rand = mulberry32(seed);
  const p1 = rand() * Math.PI * 2;
  const p2 = rand() * Math.PI * 2;
  const f1 = 1 + Math.floor(rand() * 2);
  const f2 = 3 + Math.floor(rand() * 2);
  const amp = (wobblePct / 100) * current;
  const pts: number[] = [];
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    // Smoothstep base from start to current.
    const base = start + (current - start) * (t * t * (3 - 2 * t));
    const wobble =
      (Math.sin(t * f1 * Math.PI + p1) * 0.7 +
        Math.sin(t * f2 * Math.PI + p2) * 0.3) *
      Math.sin(t * Math.PI) *
      amp;
    pts.push(base + wobble);
  }
  pts[n - 1] = current;
  return pts;
}

/** Catmull-Rom → cubic bezier smoothing for a polyline. */
export function smoothPath(pts: SvgPt[]): string {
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
