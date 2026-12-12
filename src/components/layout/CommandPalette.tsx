import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  Coins,
  Download,
  Image as ImageIcon,
  LayoutDashboard,
  Search,
  Settings,
  ShieldCheck,
  Wallet,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useLanguage } from '../../i18n/useLanguage';
import { TRANSLATIONS } from '../../i18n/translations';
import { VIEWS } from '../../lib/router';
import { isAddress, shortenAddress } from '../../lib/format';
import { isEnsName, resolveAddressInput } from '../../lib/ens';
import type { Address, View } from '../../types';
import Portal from '../ui/Portal';

const VIEW_ICONS: Record<View, LucideIcon> = {
  overview: LayoutDashboard,
  crypto: Coins,
  nft: ImageIcon,
  security: ShieldCheck,
  activity: Activity,
};

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  /** Switch to a view and close the palette. */
  onNavigate: (view: View) => void;
  /** Inspect an address (sets the watch address, goes to Overview). */
  onInspect: (address: Address) => void;
  /** Open the Settings slide-over drawer. */
  onOpenSettings: () => void;
  /** Open the Export Portfolio Report modal. */
  onOpenExportReport: () => void;
}

type Item =
  | { kind: 'view'; view: View; label: string; hint: string }
  | { kind: 'address'; address: Address; ensName?: string }
  | {
      kind: 'action';
      id: 'settings' | 'export-report';
      label: string;
      hint: string;
    };

/**
 * Quick command palette — Ctrl+K / Cmd+K or the Topbar trigger.
 * Type to filter the 5 views and the Open Settings / Export Portfolio
 * Report actions, or paste any 0x EVM address to inspect it
 * immediately. Arrow keys + Enter to pick, Esc to close.
 */
export default function CommandPalette({
  open,
  onClose,
  onNavigate,
  onInspect,
  onOpenSettings,
  onOpenExportReport,
}: CommandPaletteProps) {
  const { t } = useLanguage();
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (open) {
      setQuery('');
      setSelected(0);
      // Focus after mount so typing works immediately.
      window.setTimeout(() => inputRef.current?.focus(), 0);
    }
  }, [open ]);

  const [ensState, setEnsState] = useState<{
    inputKey: string;
    name: string;
    address: Address;
  } | null>(null);
  const ensHit =
    ensState && ensState.inputKey === query.trim().toLowerCase()
      ? ensState
      : null;
  const ensBusy = isEnsName(query.trim()) && ensHit === null;

  // ENS names typed in the palette resolve (debounced) into an
  // inspect action, same as a pasted 0x address. State is only
  // written from the async callback; "busy" is derived.
  useEffect(() => {
    const trimmed = query.trim();
    if (!open || !isEnsName(trimmed)) return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      void resolveAddressInput(trimmed).then((res) => {
        if (cancelled) return;
        setEnsState(
          res.ok && res.ensName
            ? { inputKey: trimmed.toLowerCase(), name: res.ensName, address: res.address }
            : { inputKey: trimmed.toLowerCase(), name: '', address: '' as Address },
        );
      });
    }, 500);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [open, query]);

  const items = useMemo<Item[]>(() => {
    const q = query.trim().toLowerCase();
    const out: Item[] = [];
    if (isAddress(query.trim())) {
      out.push({ kind: 'address', address: query.trim() as Address });
    } else if (ensHit && ensHit.name !== '') {
      out.push({
        kind: 'address',
        address: ensHit.address,
        ensName: ensHit.name,
      });
    }
    for (const v of VIEWS) {
      const label = t(v.labelKey);
      const hint = t(v.descriptionKey);
      if (
        q === '' ||
        label.toLowerCase().includes(q) ||
        hint.toLowerCase().includes(q) ||
        TRANSLATIONS.en[v.labelKey].toLowerCase().includes(q) ||
        TRANSLATIONS.en[v.descriptionKey].toLowerCase().includes(q)
      ) {
        out.push({ kind: 'view', view: v.id, label, hint });
      }
    }
    // Settings action — matches "settings" / "preferences" / empty query.
    if (
      q === '' ||
      'settings'.includes(q) ||
      'preferences'.includes(q) ||
      'options'.includes(q) ||
      'pengaturan'.includes(q) ||
      'preferensi'.includes(q)
    ) {
      out.push({
        kind: 'action',
        id: 'settings',
        label: t('layout.palette.openSettings'),
        hint: t('layout.palette.openSettingsHint'),
      });
    }
    // Export report action — matches "export" / "report" / "download" / empty query.
    if (
      q === '' ||
      'export'.includes(q) ||
      'report'.includes(q) ||
      'download'.includes(q) ||
      'portfolio'.includes(q) ||
      'ekspor'.includes(q) ||
      'laporan'.includes(q) ||
      'unduh'.includes(q) ||
      'portofolio'.includes(q)
    ) {
      out.push({
        kind: 'action',
        id: 'export-report',
        label: t('layout.palette.exportReport'),
        hint: t('layout.palette.exportReportHint'),
      });
    }
    return out;
  }, [query, ensHit, t]);

  useEffect(() => {
    if (!open) return;
    const el = listRef.current?.querySelector<HTMLElement>(
      `[data-index="${selected}"]`,
    );
    el?.scrollIntoView({ block: 'nearest' });
  }, [selected, open]);

  if (!open) return null;

  function pick(item: Item): void {
    if (item.kind === 'view') {
      onNavigate(item.view);
    } else if (item.kind === 'action') {
      if (item.id === 'export-report') {
        onOpenExportReport();
      } else {
        onOpenSettings();
      }
    } else {
      onInspect(item.address);
    }
    onClose();
  }

  return (
    <Portal>
    <div
      className="anim-fade fixed inset-0 z-50 flex items-start justify-center p-4 pt-[12vh]"
      role="dialog"
      aria-modal="true"
      aria-label={t('layout.palette.quickCommands')}
    >
      <button
        aria-label={t('common.close')}
        onClick={onClose}
        className="absolute inset-0 bg-black/75 backdrop-blur-sm"
      />
      <div className="relative w-full max-w-lg overflow-hidden rounded-xl border border-line bg-[#111114] shadow-2xl shadow-black/60">
        <div className="flex items-center gap-2.5 border-b border-line px-4 py-3">
          <Search className="h-4 w-4 shrink-0 text-muted" />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setSelected(0);
            }}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') {
                e.preventDefault();
                setSelected((s) => Math.min(s + 1, items.length - 1));
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                setSelected((s) => Math.max(s - 1, 0));
              } else if (e.key === 'Enter') {
                e.preventDefault();
                const item = items[selected];
                if (item) pick(item);
              } else if (e.key === 'Escape') {
                e.preventDefault();
                onClose();
              }
            }}
            type="text"
            spellCheck={false}
            placeholder={t('layout.palette.placeholder')}
            aria-label={t('layout.palette.quickCommands')}
            className="min-w-0 flex-1 bg-transparent text-sm text-ink placeholder:text-muted focus:outline-none"
          />
          <kbd className="rounded-md border border-line bg-bg px-1.5 py-0.5 font-mono text-[10px] text-muted">
            ESC
          </kbd>
        </div>

        <div
          ref={listRef}
          className="max-h-[50vh] overflow-y-auto p-2"
          role="listbox"
          aria-label={t('layout.palette.results')}
        >
          {items.length === 0 && (
            <p className="px-3 py-6 text-center text-sm text-muted">
              {ensBusy
                ? t('layout.palette.resolvingEns')
                : t('layout.palette.noMatches')}
            </p>
          )}
          {items.map((item, i) => {
            const active = i === selected;
            if (item.kind === 'address') {
              return (
                <button
                  key="address"
                  data-index={i}
                  role="option"
                  aria-selected={active}
                  onMouseEnter={() => setSelected(i)}
                  onClick={() => pick(item)}
                  className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left transition-colors ${
                    active ? 'bg-accent/15 text-white' : 'text-slate-200'
                  }`}
                >
                  <Wallet className="h-4 w-4 shrink-0 text-accent-2" />
                  <span className="min-w-0">
                    <span className="block text-sm font-semibold">
                      {t('layout.palette.inspectTarget', {
                        target: item.ensName
                          ? `${item.ensName} (${shortenAddress(item.address)})`
                          : shortenAddress(item.address),
                      })}
                    </span>
                    <span className="block truncate text-xs text-muted">
                      {t('layout.palette.inspectHint')}
                    </span>
                  </span>
                  <span className="ml-auto shrink-0 font-mono text-xs text-muted">
                    0x…
                  </span>
                </button>
              );
            }
            const Icon =
              item.kind === 'action'
                ? item.id === 'export-report'
                  ? Download
                  : Settings
                : VIEW_ICONS[item.view];
            return (
              <button
                key={item.kind === 'action' ? item.id : item.view}
                data-index={i}
                role="option"
                aria-selected={active}
                onMouseEnter={() => setSelected(i)}
                onClick={() => pick(item)}
                className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left transition-colors ${
                  active ? 'bg-accent/15 text-white' : 'text-slate-200'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0 text-accent-2" />
                <span className="min-w-0">
                  <span className="block text-sm font-semibold">
                    {item.label}
                  </span>
                  <span className="block truncate text-xs text-muted">
                    {item.hint}
                  </span>
                </span>
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-4 border-t border-line px-4 py-2.5 text-[11px] text-muted">
          <span>
            <kbd className="rounded border border-line bg-bg px-1 py-0.5 font-mono">
              ↑
            </kbd>{' '}
            <kbd className="rounded border border-line bg-bg px-1 py-0.5 font-mono">
              ↓
            </kbd>{' '}
            {t('layout.palette.select')}
          </span>
          <span>
            <kbd className="rounded border border-line bg-bg px-1 py-0.5 font-mono">
              Enter
            </kbd>{' '}
            {t('layout.palette.open')}
          </span>
          <span>
            <kbd className="rounded border border-line bg-bg px-1 py-0.5 font-mono">
              Esc
            </kbd>{' '}
            {t('layout.palette.close')}
          </span>
        </div>
      </div>
    </div>
    </Portal>
  );
}
