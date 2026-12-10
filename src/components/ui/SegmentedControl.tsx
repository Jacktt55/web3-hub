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
}

export default function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
}: SegmentedControlProps<T>) {
  return (
    <div
      className="inline-flex gap-1 rounded-lg border border-line bg-surface p-1"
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
            className={`rounded-md px-3.5 py-1.5 text-sm font-medium transition-colors duration-150 ${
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
