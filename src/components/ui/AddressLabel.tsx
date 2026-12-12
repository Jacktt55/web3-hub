import { useEffect, useRef, useState } from 'react';
import { Tag, Trash2 } from 'lucide-react';
import {
  ADDRESS_LABEL_BADGE_VARIANT,
  ADDRESS_LABEL_MAX_LENGTH,
  ADDRESS_LABEL_STATUSES,
  deleteAddressLabel,
  saveAddressLabel,
  useAddressLabel,
  type AddressLabelStatus,
} from '../../lib/addressLabels';
import { shortenAddress } from '../../lib/format';
import { useLanguage } from '../../i18n/useLanguage';
import type { TranslationKey } from '../../i18n/translations';
import Badge from './Badge';

const STATUS_KEY: Record<AddressLabelStatus, TranslationKey> = {
  Safe: 'misc.label.statusSafe',
  Trusted: 'misc.label.statusTrusted',
  Watch: 'misc.label.statusWatch',
  Risky: 'misc.label.statusRisky',
};

/**
 * Saved-label badge for an address — renders nothing until the
 * user has labeled it. Color coding is consistent everywhere:
 * Safe green, Trusted blue, Watch amber, Risky red.
 */
export function AddressLabelBadge({ address }: { address: string }) {
  const { t } = useLanguage();
  const saved = useAddressLabel(address);
  if (!saved) return null;
  return (
    <Badge
      variant={ADDRESS_LABEL_BADGE_VARIANT[saved.status]}
      className="font-sans"
    >
      <span title={`${t(STATUS_KEY[saved.status])} · ${address}`}>{saved.label}</span>
    </Badge>
  );
}

/**
 * Compact tag action next to a contract/spender address. Opens a
 * tiny inline popover to name the address and pick a status in one
 * click (edit + delete included when a label already exists).
 * Propagation is stopped so row clicks, Scan buttons and explorer
 * links around it keep working untouched.
 */
export function AddressLabelButton({
  address,
  suggestedLabel,
  className = '',
}: {
  address: string;
  /** Extra classes, e.g. hover-reveal on desktop rows. */
  className?: string;
  /** Pre-filled name for a fresh label, e.g. the spender's name. */
  suggestedLabel?: string;
}) {
  const { t } = useLanguage();
  const saved = useAddressLabel(address);
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState('');
  const [status, setStatus] = useState<AddressLabelStatus>('Safe');
  const rootRef = useRef<HTMLSpanElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // Close on outside click / Escape while the popover is open.
  useEffect(() => {
    if (!open) return;
    function onPointerDown(e: PointerEvent) {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    }
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') setOpen(false);
    }
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    inputRef.current?.focus();
    inputRef.current?.select();
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open ]);

  function toggle() {
    if (!open) {
      setDraft(saved?.label ?? suggestedLabel ?? '');
      setStatus(saved?.status ?? 'Safe');
    }
    setOpen((v) => !v);
  }

  function save() {
    if (saveAddressLabel(address, draft, status)) setOpen(false);
  }

  const canSave = draft.trim() !== '';

  return (
    <span ref={rootRef} className="relative inline-flex shrink-0">
      <button
        type="button"
        title={
          saved
            ? t('misc.label.editTitle', {
                label: saved.label,
                status: t(STATUS_KEY[saved.status]),
              })
            : t('misc.label.labelAddress', {
                address: shortenAddress(address),
              })
        }
        aria-label={
          saved
            ? t('misc.label.editFor', { address: shortenAddress(address) })
            : t('misc.label.labelAddress', {
                address: shortenAddress(address),
              })
        }
        aria-expanded={open}
        onClick={(e) => {
          e.stopPropagation();
          toggle();
        }}
        onKeyDown={(e) => e.stopPropagation()}
        className={`inline-flex min-h-7 items-center gap-1 rounded-full border px-2 py-1 font-sans text-[10px] font-semibold transition duration-150 ${open ? 'opacity-100' : ''} ${className} ${
          saved
            ? 'border-accent/40 text-accent hover:border-accent hover:text-white'
            : 'border-line text-muted hover:border-accent hover:text-white'
        }`}
      >
        <Tag className="h-3 w-3" />
        {t('misc.label.label')}
      </button>

      {open && (
        <span
          role="dialog"
          aria-label={t('misc.label.labelAddress', { address: shortenAddress(address) })}
          onClick={(e) => e.stopPropagation()}
          onKeyDown={(e) => e.stopPropagation()}
          className="anim-fade absolute left-0 top-full z-50 mt-1.5 block w-60 rounded-xl border border-line bg-surface-solid p-3 text-left shadow-2xl shadow-black/60"
        >
          <span className="block font-mono text-[11px] text-muted">
            {shortenAddress(address)}
          </span>
          <input
            ref={inputRef}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && canSave) save();
            }}
            type="text"
            spellCheck={false}
            maxLength={ADDRESS_LABEL_MAX_LENGTH}
            placeholder={t('misc.label.namePlaceholder')}
            aria-label={t('misc.label.name')}
            className="mt-2 w-full rounded-lg border border-line bg-bg px-2.5 py-2 font-sans text-sm text-ink placeholder:text-muted focus:border-accent focus:outline-none"
          />
          <span className="mt-2 flex flex-wrap gap-1.5">
            {ADDRESS_LABEL_STATUSES.map((s) => (
              <button
                key={s}
                type="button"
                aria-pressed={status === s}
                onClick={() => setStatus(s)}
                className={`rounded-full border px-2.5 py-1 font-sans text-[11px] font-bold transition-colors duration-150 ${
                  status === s
                    ? 'border-accent bg-accent/15 text-accent'
                    : 'border-line text-muted hover:border-white/20 hover:text-white'
                }`}
              >
                {t(STATUS_KEY[s])}
              </button>
            ))}
          </span>
          <span className="mt-3 flex items-center gap-2">
            <button
              type="button"
              onClick={save}
              disabled={!canSave}
              className="rounded-lg bg-accent px-3.5 py-1.5 font-sans text-xs font-semibold text-white transition-colors hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {t('misc.label.save')}
            </button>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="rounded-lg border border-line px-3 py-1.5 font-sans text-xs font-semibold text-muted transition-colors hover:text-white"
            >
              {t('common.cancel')}
            </button>
            {saved && (
              <button
                type="button"
                title={t('misc.label.deleteTitle', { label: saved.label })}
                aria-label={t('misc.label.delete', { label: saved.label })}
                onClick={() => {
                  deleteAddressLabel(address);
                  setOpen(false);
                }}
                className="ml-auto rounded-lg p-1.5 text-muted transition-colors hover:bg-loss/10 hover:text-loss"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            )}
          </span>
        </span>
      )}
    </span>
  );
}
