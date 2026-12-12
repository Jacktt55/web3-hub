import { useEffect, useState, type ReactNode } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  Plus,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import DetailDrawer from './DetailDrawer';
import SegmentedControl from '../ui/SegmentedControl';
import {
  CURRENCIES,
  shortenAddress,
  type BaseCurrency,
} from '../../lib/format';
import {
  useSettings,
  type DustThreshold,
  type RefreshIntervalSec,
} from '../../lib/settings';
import type { UseWatchlist, WatchlistEntry } from '../../lib/watchlist';
import { resolveAddressInput } from '../../lib/ens';
import {
  ADDRESS_LABEL_BADGE_VARIANT,
  deleteAddressLabel,
  useAddressLabels,
} from '../../lib/addressLabels';
import Badge from '../ui/Badge';

interface SettingsDrawerProps {
  open: boolean;
  onClose: () => void;
  /** The same watchlist state the header switcher reads/writes. */
  watchlist: UseWatchlist;
}

function Section({
  title,
  hint,
  children,
}: {
  title: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <section className="border-b border-line pb-5 last:border-0">
      <h3 className="text-sm font-bold text-white">{title}</h3>
      {hint && (
        <p className="mt-1 text-xs leading-relaxed text-muted">{hint}</p>
      )}
      <div className="mt-3 space-y-3">{children}</div>
    </section>
  );
}

function FieldLabel({ children }: { children: ReactNode }) {
  return (
    <p className="text-xs font-semibold text-slate-300">{children}</p>
  );
}

/** Address book list: every saved contract label + one-click delete. */
function SavedContractLabels() {
  const labels = useAddressLabels();
  const entries = Object.entries(labels).sort((a, b) =>
    a[1].label.localeCompare(b[1].label),
  );

  if (entries.length === 0) {
    return (
      <p className="rounded-lg border border-line bg-bg px-3 py-2.5 text-xs text-muted">
        No saved labels yet — use the Label button next to an address in
        Activity, Allowances, or Contract Scan.
      </p>
    );
  }

  return (
    <div className="space-y-2">
      {entries.map(([address, saved]) => (
        <div
          key={address}
          className="flex items-center gap-2 rounded-lg border border-line bg-bg px-2.5 py-2"
        >
          <Badge variant={ADDRESS_LABEL_BADGE_VARIANT[saved.status]}>
            {saved.label}
          </Badge>
          <span className="shrink-0 text-[11px] font-medium text-muted">
            {saved.status}
          </span>
          <span
            className="min-w-0 flex-1 truncate font-mono text-xs text-muted"
            title={address}
          >
            {shortenAddress(address, 6)}
          </span>
          <button
            onClick={() => deleteAddressLabel(address)}
            title={`Delete label "${saved.label}"`}
            aria-label={`Delete label ${saved.label}`}
            className="shrink-0 rounded-lg p-1.5 text-muted transition-colors hover:bg-loss/10 hover:text-loss"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      ))}
    </div>
  );
}

/** One watchlist row: editable label, copy + remove. */
function WatchlistRow({
  entry,
  onRename,
  onRemove,
  copied,
  onCopy,
}: {
  entry: WatchlistEntry;
  onRename: (id: string, label: string) => void;
  onRemove: (id: string) => void;
  copied: boolean;
  onCopy: (address: string, id: string) => void;
}) {
  const [draft, setDraft] = useState(entry.label);
  // No sync effect here: the parent keys each row by `${id}:${label}`,
  // so an external rename remounts the row with a fresh draft.

  return (
    <div className="flex items-center gap-2 rounded-lg border border-line bg-bg px-2.5 py-2">
      <input
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => {
          if (draft.trim() !== '' && draft !== entry.label) {
            onRename(entry.id, draft);
          } else {
            setDraft(entry.label);
          }
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
        }}
        aria-label={`Label for ${entry.address}`}
        className="min-w-0 flex-1 rounded-md bg-transparent px-1 py-1 text-sm font-medium text-white focus:bg-surface focus:outline-none"
      />
      <span className="shrink-0 font-mono text-xs text-muted">
        {entry.ensName && entry.label !== entry.ensName
          ? `${entry.ensName} (${shortenAddress(entry.address)})`
          : entry.ensName
            ? `(${shortenAddress(entry.address)})`
            : shortenAddress(entry.address, 6)}
      </span>
      <button
        onClick={() => void onCopy(entry.address, entry.id)}
        title={copied ? 'Copied!' : `Copy ${entry.address}`}
        aria-label={copied ? 'Copied!' : `Copy ${entry.label}`}
        className="rounded-lg p-1.5 text-muted transition-colors hover:bg-surface-2 hover:text-white"
      >
        {copied ? (
          <Check className="h-3.5 w-3.5 text-accent" />
        ) : (
          <Copy className="h-3.5 w-3.5" />
        )}
      </button>
      <button
        onClick={() => onRemove(entry.id)}
        title={`Remove "${entry.label}" from watchlist`}
        aria-label={`Remove ${entry.label}`}
        className="rounded-lg p-1.5 text-muted transition-colors hover:bg-loss/10 hover:text-loss"
      >
        <Trash2 className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}

/**
 * Settings slide-over — right side, max-w-md, backdrop blur, Esc /
 * backdrop click to close. Every control writes straight into the
 * centralized settings context (localStorage), so preferences apply
 * instantly and survive reloads. All labels are English.
 */
export default function SettingsDrawer({
  open,
  onClose,
  watchlist,
}: SettingsDrawerProps) {
  const {
    settings,
    setBaseCurrency,
    setDustThreshold,
    setRefreshInterval,
    applyCustomRpc,
    resetSettings,
    applyCustomRpcUnverified,
    clearRpcError,
    fxRates,
    fxSource,
    fxUpdatedAt,
    rpcStatus,
    rpcChainId,
    rpcError,
    formatMoneyCompact,
  } = useSettings();

  const [rpcInput, setRpcInput] = useState('');
  const [rpcBusy, setRpcBusy] = useState(false);
  /**
   * URL whose probe failed in a way that leaves it possibly usable
   * (network/CORS block, timeout, HTTP 5xx) — the drawer offers an
   * "Apply anyway" button for it. Null otherwise.
   */
  const [rpcFailedUrl, setRpcFailedUrl] = useState<string | null>(null);
  const [newAddress, setNewAddress] = useState('');
  const [newLabel, setNewLabel] = useState('');
  const [addError, setAddError] = useState('');
  const [addOk, setAddOk] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [resolving, setResolving] = useState(false);
  const [resetArmed, setResetArmed] = useState(false);
  const [resetDone, setResetDone] = useState(false);

  // Sync the RPC input with the stored URL whenever the drawer opens.
  useEffect(() => {
    if (open) {
      setRpcInput(settings.customRpcUrl ?? '');
      setRpcFailedUrl(null);
      setResetArmed(false);
      setResetDone(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open ]);

  // Esc closes the drawer (DetailDrawer already handles backdrop click).
  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent): void {
      if (e.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  // Reset confirmation auto-disarms after 5s.
  useEffect(() => {
    if (!resetArmed) return;
    const t = window.setTimeout(() => setResetArmed(false), 5000);
    return () => window.clearTimeout(t);
  }, [resetArmed]);

  async function handleSaveRpc(): Promise<void> {
    if (rpcBusy) return;
    setRpcBusy(true);
    setRpcFailedUrl(null);
    const res = await applyCustomRpc(rpcInput.trim() === '' ? null : rpcInput);
    setRpcBusy(false);
    if (!res.ok) {
      // Network/CORS blocks, timeouts and HTTP 5xx leave the
      // endpoint possibly usable — offer to apply it anyway (the
      // reads fall back to the defaults if it fails).
      if (res.canApplyAnyway && rpcInput.trim() !== '') {
        setRpcFailedUrl(rpcInput.trim());
      }
    }
    // The result message is rendered from the context RPC state
    // (see rpcDetail below) — no second local copy, so the status
    // line and the detail line can never disagree.
  }

  /** Apply a probe-failed URL anyway, clearly marked unverified. */
  function handleApplyRpcAnyway(): void {
    if (rpcBusy || rpcFailedUrl === null) return;
    applyCustomRpcUnverified(rpcFailedUrl);
    setRpcFailedUrl(null);
  }

  async function handleResetRpc(): Promise<void> {
    if (rpcBusy) return;
    setRpcBusy(true);
    await applyCustomRpc(null);
    setRpcBusy(false);
    setRpcInput('');
    setRpcFailedUrl(null);
  }

  async function handleAddWatchlist(): Promise<void> {
    if (resolving) return;
    setResolving(true);
    const resolved = await resolveAddressInput(newAddress);
    setResolving(false);
    if (!resolved.ok) {
      setAddError(resolved.error);
      setAddOk('');
      return;
    }
    const res = watchlist.addEntry(
      resolved.address,
      newLabel,
      resolved.ensName,
    );
    if (!res.ok) {
      setAddError(res.error);
      setAddOk('');
      return;
    }
    setAddError('');
    setAddOk(`"${res.entry.label}" added to watchlist.`);
    setNewAddress('');
    setNewLabel('');
  }

  async function handleCopy(address: string, id: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(address);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId((c) => (c === id ? null : c)), 2000);
    } catch {
      // Clipboard unavailable — the address is still shown in full
      // on hover via the title attribute.
    }
  }

  function handleResetAll(): void {
    if (!resetArmed) {
      setResetArmed(true);
      return;
    }
    resetSettings();
    setResetArmed(false);
    setResetDone(true);
    setRpcInput('');
    setRpcFailedUrl(null);
  }

  const dustValue =
    settings.dustThreshold === 0 ? 'off' : String(settings.dustThreshold);
  const refreshValue =
    settings.refreshInterval === 0
      ? 'manual'
      : String(settings.refreshInterval);

  /**
   * The full RPC status message, rendered exactly once in the detail
   * line below the field. Derived from the persisted context state
   * (rpcStatus / rpcError / rpcChainId) — not a second local copy —
   * so it can never disagree with the short indicator next to
   * Reset, and it survives the drawer being reopened. No detail
   * line while testing; the short indicator covers that state.
   */
  const rpcDetail: { kind: 'ok' | 'error' | 'info'; text: string } | null =
    rpcStatus === 'error' && rpcError !== null
      ? { kind: 'error', text: rpcError }
      : rpcStatus === 'ok'
        ? {
            kind: 'ok',
            text: `Connected — Ethereum chain ${rpcChainId ?? '?'}.`,
          }
        : rpcStatus === 'unverified'
          ? {
              kind: 'info',
              text: 'Applied without verification — reads will fall back to the default endpoints if this one fails.',
            }
          : rpcStatus === 'default'
            ? { kind: 'info', text: 'Using default public endpoints.' }
            : null;

  return (
    <DetailDrawer open={open} onClose={onClose} title="Settings">
      <div className="space-y-5 text-sm">
        <Section
          title="Display & Portfolio"
          hint="How values are shown across Net Worth, Holdings, and Live Prices."
        >
          <div>
            <FieldLabel>Base Currency</FieldLabel>
            <div className="mt-1.5">
              <SegmentedControl
                options={CURRENCIES.map((c) => ({
                  id: c.id,
                  label: c.label,
                }))}
                value={settings.baseCurrency}
                onChange={(c: BaseCurrency) => setBaseCurrency(c)}
                ariaLabel="Base currency"
              />
            </div>
            <p className="mt-1.5 text-xs text-muted">
              Converted from USD prices · Rates:{' '}
              {fxSource === 'live' ? (
                <>
                  live
                  {fxUpdatedAt !== null &&
                    ` · updated ${new Date(fxUpdatedAt).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}`}
                  {` · €1 = $${(1 / fxRates.EUR).toFixed(2)} · Rp1 = $${(1 / fxRates.IDR).toFixed(6)}`}
                </>
              ) : (
                'fallback (static) — live fetch unavailable'
              )}
            </p>
          </div>

          <div>
            <FieldLabel>Global Dust Threshold</FieldLabel>
            <div className="mt-1.5">
              <SegmentedControl
                options={[
                  { id: 'off', label: 'Off' },
                  { id: '1', label: `<${formatMoneyCompact(1)}` },
                  { id: '10', label: `<${formatMoneyCompact(10)}` },
                  { id: '50', label: `<${formatMoneyCompact(50)}` },
                ]}
                value={dustValue}
                onChange={(v) =>
                  setDustThreshold(
                    v === 'off' ? 0 : (Number.parseInt(v, 10) as DustThreshold),
                  )
                }
                ariaLabel="Global dust threshold"
              />
            </div>
            <p className="mt-1.5 text-xs text-muted">
              Hides low-value rows in Holdings and Token Portfolio. Applies
              to USD value · synced with the “Hide dust” toggle.
            </p>
          </div>
        </Section>

        <Section
          title="Network & Data Refresh"
          hint="How the app fetches live data."
        >
          <div>
            <FieldLabel>Auto-Refresh Interval</FieldLabel>
            <div className="mt-1.5">
              <SegmentedControl
                options={[
                  { id: '15', label: '15s' },
                  { id: '30', label: '30s' },
                  { id: '60', label: '60s' },
                  { id: 'manual', label: 'Manual only' },
                ]}
                value={refreshValue}
                onChange={(v) =>
                  setRefreshInterval(
                    v === 'manual'
                      ? 0
                      : (Number.parseInt(v, 10) as RefreshIntervalSec),
                  )
                }
                ariaLabel="Auto-refresh interval"
              />
            </div>
            <p className="mt-1.5 text-xs text-muted">
              Controls the background polling shown in the “Live · updated”
              status bar. Manual only stops background polling — use the
              refresh button instead.
            </p>
          </div>

          <div>
            <FieldLabel>Custom Ethereum RPC URL (Optional)</FieldLabel>
            <div className="mt-1.5 flex gap-2">
              <input
                value={rpcInput}
                onChange={(e) => {
                  setRpcInput(e.target.value);
                  setRpcFailedUrl(null);
                  // A stale probe error must not survive the user
                  // typing a new URL or emptying the field.
                  if (
                    e.target.value.trim() === '' ||
                    rpcStatus === 'error'
                  ) {
                    clearRpcError();
                  }
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') void handleSaveRpc();
                }}
                type="url"
                spellCheck={false}
                placeholder="https://eth-mainnet.g.alchemy.com/v2/…"
                aria-label="Custom Ethereum RPC URL"
                className="min-w-0 flex-1 rounded-lg border border-line bg-bg px-2.5 py-2 font-mono text-xs text-ink placeholder:text-muted focus:border-accent focus:outline-none"
              />
              <button
                onClick={() => void handleSaveRpc()}
                disabled={rpcBusy}
                className="shrink-0 rounded-lg bg-accent px-3 py-2 text-xs font-semibold text-white transition-colors hover:brightness-110 disabled:opacity-60"
              >
                {rpcBusy ? 'Testing…' : 'Save & Test'}
              </button>
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <button
                onClick={() => void handleResetRpc()}
                disabled={
                  rpcBusy ||
                  (settings.customRpcUrl === null &&
                    rpcInput.trim() === '')
                }
                className="rounded-lg border border-line bg-surface px-3 py-1.5 text-xs font-semibold text-slate-300 transition-colors hover:border-white/15 hover:text-white disabled:opacity-50"
              >
                Reset to Default
              </button>
              {rpcStatus === 'ok' && (
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-accent">
                  <span className="h-1.5 w-1.5 rounded-full bg-accent" />
                  Connected
                </span>
              )}
              {rpcStatus === 'unverified' && (
                <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-400">
                  <AlertTriangle className="h-3.5 w-3.5" />
                  Unverified
                </span>
              )}
              {rpcStatus === 'testing' && (
                <span className="text-xs text-muted">Testing…</span>
              )}
              {rpcStatus === 'error' && (
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-loss">
                  <span className="h-1.5 w-1.5 rounded-full bg-loss" />
                  Error
                </span>
              )}
              {rpcStatus === 'default' && (
                <span className="inline-flex items-center gap-1.5 text-xs text-muted">
                  <span className="h-1.5 w-1.5 rounded-full bg-muted" />
                  Default
                </span>
              )}
            </div>
            {rpcFailedUrl !== null && (
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <button
                  onClick={handleApplyRpcAnyway}
                  disabled={rpcBusy}
                  className="rounded-lg border border-amber-400/40 bg-amber-400/10 px-3 py-1.5 text-xs font-semibold text-amber-300 transition-colors hover:border-amber-400/60 disabled:opacity-50"
                >
                  Apply anyway
                </button>
                <span className="text-xs text-muted">
                  The probe could not verify this endpoint — it may be
                  blocked by the browser or temporarily down. Reads fall
                  back to the default endpoints if it fails.
                </span>
              </div>
            )}
            {rpcDetail !== null && (
              <p
                className={`mt-1.5 text-xs ${
                  rpcDetail.kind === 'error'
                    ? 'text-loss'
                    : rpcDetail.kind === 'ok'
                      ? 'text-accent'
                      : 'text-muted'
                }`}
              >
                {rpcDetail.text}
              </p>
            )}
            <p className="mt-1.5 text-xs text-muted">
              Your own Alchemy, Infura, or public endpoint for Ethereum
              reads. The URL is validated and probed before it is applied;
              if the probe cannot reach it (for example a browser CORS
              block), you can still apply it — reads fall back to the
              defaults if it fails.
            </p>
          </div>
        </Section>

        <Section
          title="Wallet & Watchlist Manager"
          hint="Saved addresses — synced with the header Wallet Switcher. Click a label to rename it."
        >
          {watchlist.entries.length === 0 ? (
            <p className="rounded-lg border border-line bg-bg px-3 py-2.5 text-xs text-muted">
              No saved addresses yet — add one below.
            </p>
          ) : (
            <div className="space-y-2">
              {watchlist.entries.map((e) => (
                <WatchlistRow
                  key={`${e.id}:${e.label}`}
                  entry={e}
                  onRename={watchlist.renameEntry}
                  onRemove={watchlist.removeEntry}
                  copied={copiedId === e.id}
                  onCopy={handleCopy}
                />
              ))}
            </div>
          )}

          <div>
            <FieldLabel>Add Watchlist Address</FieldLabel>
            <div className="mt-1.5 space-y-2">
              <input
                value={newAddress}
                onChange={(e) => {
                  setNewAddress(e.target.value);
                  setAddError('');
                  setAddOk('');
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') void handleAddWatchlist();
                }}
                type="text"
                spellCheck={false}
                placeholder="0x… address or name.eth"
                aria-label="New watchlist address"
                className="w-full rounded-lg border border-line bg-bg px-2.5 py-2 font-mono text-xs text-ink placeholder:text-muted focus:border-accent focus:outline-none"
              />
              <div className="flex gap-2">
                <input
                  value={newLabel}
                  onChange={(e) => {
                    setNewLabel(e.target.value);
                    setAddError('');
                    setAddOk('');
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') void handleAddWatchlist();
                  }}
                  type="text"
                  spellCheck={false}
                  placeholder="Label, e.g. Main Vault"
                  aria-label="Address label"
                  className="min-w-0 flex-1 rounded-lg border border-line bg-bg px-2.5 py-2 text-xs text-ink placeholder:text-muted focus:border-accent focus:outline-none"
                />
                <button
                  onClick={() => void handleAddWatchlist()}
                  className="flex shrink-0 items-center gap-1.5 rounded-lg bg-accent px-3 py-2 text-xs font-semibold text-white transition-colors hover:brightness-110"
                >
                  <Plus className="h-3.5 w-3.5" />
                  {resolving ? 'Resolving…' : 'Add'}
                </button>
              </div>
              {addError !== '' && (
                <p className="text-xs text-loss">{addError}</p>
              )}
              {addOk !== '' && <p className="text-xs text-accent">{addOk}</p>}
            </div>
          </div>
        </Section>

        <Section
          title="Saved Contract Labels"
          hint="Your address book — labels you tagged Safe, Trusted, Watch, or Risky from Activity, Allowances, or Contract Scan. Stored only in this browser."
        >
          <SavedContractLabels />
        </Section>

        <section className="rounded-xl border border-loss/30 bg-loss/5 p-4">
          <h3 className="flex items-center gap-2 text-sm font-bold text-white">
            <AlertTriangle className="h-4 w-4 text-loss" />
            Danger Zone
          </h3>
          <p className="mt-1 text-xs leading-relaxed text-muted">
            Reset clears only your preferences: base currency, dust
            threshold, refresh interval, and custom RPC URL. Your
            watchlist, privacy mode, and gas alert settings are kept.
          </p>
          <button
            onClick={handleResetAll}
            className={`mt-3 flex items-center gap-2 rounded-lg border px-3 py-2 text-xs font-semibold transition-colors ${
              resetArmed
                ? 'border-loss bg-loss text-white hover:brightness-110'
                : 'border-loss/50 bg-transparent text-loss hover:bg-loss/10'
            }`}
          >
            <RotateCcw className="h-3.5 w-3.5" />
            {resetArmed
              ? 'Click again to confirm reset'
              : 'Reset All Preferences to Default'}
          </button>
          {resetDone && (
            <p className="mt-2 flex items-center gap-1.5 text-xs text-accent">
              <Check className="h-3.5 w-3.5" />
              Preferences reset to defaults.
            </p>
          )}
        </section>
      </div>
    </DetailDrawer>
  );
}
