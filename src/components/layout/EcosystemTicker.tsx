/**
 * Ecosystem ticker (Stage 3) — a slim, unobtrusive horizontal
 * marquee strip of supported networks + key status pills, in
 * JetBrains Mono 11px uppercase muted. Pure CSS animation, no
 * marquee library: the track holds two identical pill sets and
 * translates -50% for a seamless loop; hover pauses smoothly.
 * Presentational only — the pills are labels, not links.
 *
 * Pause is driven BOTH by CSS (.ticker:hover .ticker-track) and by
 * React state (onMouseEnter/Leave sets animationPlayState inline):
 * the CSS selector chain was verified correct, but the inline state
 * makes the pause independent of any cascade quirk, so hovering
 * anywhere over the strip always pauses and leaving always resumes
 * without a jump (play-state never resets the transform).
 */
import { useState } from 'react';
const PILLS: { label: string; guard?: boolean }[] = [
  { label: 'Ethereum Mainnet' },
  { label: 'Base L2' },
  { label: 'Arbitrum One' },
  { label: 'BNB Chain' },
  { label: 'Polygon' },
  { label: 'Solana' },
  { label: 'Approval Guard Active', guard: true },
];

function PillSet({ hidden }: { hidden?: boolean }) {
  return (
    <div
      aria-hidden={hidden || undefined}
      className="flex shrink-0 items-center"
    >
      {PILLS.map((p) => (
        <span
          key={p.label}
          className="flex items-center gap-2 px-4 font-mono text-[11px] uppercase tracking-wider whitespace-nowrap text-muted"
        >
          <i
            className={`h-1.5 w-1.5 shrink-0 rounded-full ${
              p.guard ? 'bg-profit' : 'bg-white/25'
            }`}
          />
          {p.label}
        </span>
      ))}
    </div>
  );
}

export default function EcosystemTicker() {
  const [paused, setPaused] = useState(false);
  return (
    <div
      className="ticker overflow-hidden border-y border-line/60 py-2 [mask-image:linear-gradient(90deg,transparent,black_8%,black_92%,transparent)]"
      aria-label="Supported networks and status"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
    >
      <div
        className="ticker-track flex w-max items-center"
        style={{ animationPlayState: paused ? 'paused' : 'running' }}
      >
        <PillSet />
        <PillSet hidden />
      </div>
    </div>
  );
}
