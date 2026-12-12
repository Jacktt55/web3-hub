/**
 * Minimal segmented control — one pill container, one active state.
 * Used for the Crypto, NFT, and Security tab bars so all three views
 * share the same quiet tab language.
 */
export interface SegmentedOption<T extends string> {
  id: T;
  label: string;
}

interface SegmentedControlProps<T extends string> {
  options: readonly SegmentedOption<T>[];
  value: T;
  onChange: (value: T) => void;
  ariaLabel: string;
  /**
   * 'grid2' lays options out in a 2-column grid with compact
   * nowrap labels — for long labels (e.g. IDR dust thresholds)
   * that would squeeze or overflow a single inline row.
   */
  layout?: 'inline' | 'grid2';
}

export default function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
  layout = 'inline',
}: SegmentedControlProps<T>) {
  const grid = layout === 'grid2';
  return (
    <div
      className={
        grid
          ? 'grid grid-cols-2 gap-2 rounded-lg border border-line bg-surface p-1'
          : 'inline-flex gap-1 rounded-lg border border-line bg-surface p-1'
      }
      role="tablist"
      aria-label={ariaLabel}
    >
      {options.map((o) => {
        const active = o.id === value;
        return (
          <button
            key={o.id}
            role="tab"
            aria-selected={active}
            onClick={() => onChange(o.id)}
            className={`rounded-md font-medium transition-colors duration-150 ${
              grid
                ? 'whitespace-nowrap px-2 py-1.5 text-center text-[11.5px]'
                : 'px-3.5 py-1.5 text-sm'
            } ${
              active
                ? 'bg-surface-2 text-white'
                : 'text-muted hover:text-ink'
            }`}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
