import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  Coins,
  Image as ImageIcon,
  LayoutDashboard,
  Search,
  ShieldCheck,
  Wallet,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { VIEWS } from '../../lib/router';
import { isAddress, shortenAddress } from '../../lib/format';
import type { Address, View } from '../../types';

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
}

type Item =
  | { kind: 'view'; view: View; label: string; hint: string }
  | { kind: 'address'; address: Address };

/**
 * Quick command palette — Ctrl+K / Cmd+K or the Topbar trigger.
 * Type to filter the 5 views, or paste any 0x EVM address to inspect
 * it immediately. Arrow keys + Enter to pick, Esc to close.
 */
export default function CommandPalette({
  open,
  onClose,
  onNavigate,
  onInspect,
}: CommandPaletteProps) {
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

  const items = useMemo<Item[]>(() => {
    const q = query.trim().toLowerCase();
    const out: Item[] = [];
    if (isAddress(query.trim())) {
      out.push({ kind: 'address', address: query.trim() as Address });
    }
    for (const v of VIEWS) {
      if (
        q === '' ||
        v.label.toLowerCase().includes(q) ||
        v.description.toLowerCase().includes(q)
      ) {
        out.push({
          kind: 'view',
          view: v.id,
          label: v.label,
          hint: v.description,
        });
      }
    }
    return out;
  }, [query]);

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
    } else {
      onInspect(item.address);
    }
    onClose();
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center p-4 pt-[12vh]"
      role="dialog"
      aria-modal="true"
      aria-label="Perintah cepat"
    >
      <button
        aria-label="Tutup"
        onClick={onClose}
        className="absolute inset-0 bg-black/70 backdrop-blur-sm"
      />
      <div className="relative w-full max-w-lg overflow-hidden rounded-2xl border border-line bg-surface shadow-2xl">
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
            placeholder="Pindah halaman atau tempel alamat 0x…"
            aria-label="Perintah cepat"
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
          aria-label="Hasil"
        >
          {items.length === 0 && (
            <p className="px-3 py-6 text-center text-sm text-muted">
              Tidak ada yang cocok — ketik nama halaman atau tempel alamat
              0x (40 karakter hex).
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
                  className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors ${
                    active ? 'bg-accent/15 text-white' : 'text-slate-200'
                  }`}
                >
                  <Wallet className="h-4 w-4 shrink-0 text-accent-2" />
                  <span className="min-w-0">
                    <span className="block text-sm font-semibold">
                      Inspect {shortenAddress(item.address, 6)}
                    </span>
                    <span className="block truncate text-xs text-muted">
                      Buka portofolio alamat ini di Overview
                    </span>
                  </span>
                  <span className="ml-auto shrink-0 font-mono text-xs text-muted">
                    0x…
                  </span>
                </button>
              );
            }
            const Icon = VIEW_ICONS[item.view];
            return (
              <button
                key={item.view}
                data-index={i}
                role="option"
                aria-selected={active}
                onMouseEnter={() => setSelected(i)}
                onClick={() => pick(item)}
                className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors ${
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
            pilih
          </span>
          <span>
            <kbd className="rounded border border-line bg-bg px-1 py-0.5 font-mono">
              Enter
            </kbd>{' '}
            buka
          </span>
          <span>
            <kbd className="rounded border border-line bg-bg px-1 py-0.5 font-mono">
              Esc
            </kbd>{' '}
            tutup
          </span>
        </div>
      </div>
    </div>
  );
}
