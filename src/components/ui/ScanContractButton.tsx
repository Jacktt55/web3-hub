import { ScanLine } from 'lucide-react';
import { useLanguage } from '../../i18n/useLanguage';

/**
 * Compact "Scan" cross-link button shown on Holdings, Token
 * Portfolio and Activity rows. Clicking jumps to Security Scanner
 * -> Contract Scan with the contract pre-filled and the live scan
 * already running. Propagation is stopped here so a row-level
 * click/key handler (e.g. opening the Asset Detail drawer) never
 * fires alongside it.
 */
export default function ScanContractButton({
  onScan,
  title,
  className = '',
}: {
  onScan: () => void;
  /** Extra classes, e.g. hover-reveal on desktop rows. */
  className?: string;
  /** Tooltip / accessible name, e.g. "Scan USDC contract". */
  title: string;
}) {
  const { t } = useLanguage();
  return (
    <button
      type="button"
      title={title}
      aria-label={title}
      onClick={(e) => {
        e.stopPropagation();
        onScan();
      }}
      onKeyDown={(e) => {
        // Keep Enter/Space on the button from reaching a clickable
        // row's key handler (which would also open the drawer).
        e.stopPropagation();
      }}
      className={`inline-flex min-h-7 shrink-0 items-center gap-1 rounded-full border border-line bg-bg px-2.5 py-1 text-[10px] font-semibold text-accent transition duration-150 hover:border-accent hover:text-white ${className}`}
    >
      <ScanLine className="h-3 w-3" />
      {t('misc.ui.scan')}
    </button>
  );
}
