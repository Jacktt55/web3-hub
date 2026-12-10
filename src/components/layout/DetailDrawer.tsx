import { useEffect, type ReactNode } from 'react';
import { X } from 'lucide-react';

interface DetailDrawerProps {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  /** Panel width — 'lg' is the Token Quick Inspector (max-w-lg). */
  size?: 'md' | 'lg';
}

/** Generic slide-over panel from the right — details, receipts, previews. */
export default function DetailDrawer({
  open,
  onClose,
  title,
  children,
  size = 'md',
}: DetailDrawerProps) {
  // Esc closes the drawer (backdrop click already does).
  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent): void {
      if (e.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div className="anim-fade fixed inset-0 z-50" role="dialog" aria-modal="true">
      <button
        aria-label="Close panel"
        onClick={onClose}
        className="absolute inset-0 bg-black/70 backdrop-blur-sm"
      />
      <div
        className={`anim-slide-in absolute inset-y-0 right-0 flex w-full ${size === 'lg' ? 'max-w-lg' : 'max-w-md'} flex-col border-l border-line bg-surface backdrop-blur-xl`}
      >
        <div className="flex h-16 flex-none items-center justify-between border-b border-line px-5">
          <h2 className="truncate text-base font-bold text-white">{title}</h2>
          <button
            onClick={onClose}
            aria-label="Close"
            className="rounded-lg p-2 text-muted hover:bg-surface-2 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto p-5">{children}</div>
      </div>
    </div>
  );
}
