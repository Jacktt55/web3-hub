import { useEffect, useState } from 'react';
import { Check, Eye, LogOut, ShieldCheck, Wallet, X } from 'lucide-react';
import { useAccount, useBalance, useConnect, useSwitchChain } from 'wagmi';
import { chainInfo } from '../../data';
import {
  PUBLIC_WALLET_ADDRESS,
  PUBLIC_WALLET_LABEL,
} from '../../lib/publicWallet';
import { formatUnits, isAddress, shortenAddress } from '../../lib/format';
import { isEnsName, resolveAddressInput } from '../../lib/ens';
import { fetchNativeBalances } from '../../lib/live';
import { chainIdToName, walletConnectEnabled } from '../../lib/wagmi';
import { useLanguage } from '../../i18n/useLanguage';
import { usePrivacy } from '../../lib/privacy';
import type { Address, ChainId } from '../../types';
import CopyAddressButton from '../ui/CopyAddressButton';
import Badge from '../ui/Badge';
import Portal from '../ui/Portal';

interface WalletModalProps {
  open: boolean;
  /** Active wallet (connected or manual), null when none is set yet. */
  current: Address | null;
  onClose: () => void;
  onApply: (address: Address) => void;
  onDisconnect: () => void;
}

interface NativeBalance {
  chain: ChainId;
  balance: bigint;
}

/**
 * Connect Wallet — two ways in, same read-only promise:
 *
 * 1. Real wallet (wagmi/viem): MetaMask / wallet browser (injected),
 *    WalletConnect bila VITE_WALLETCONNECT_PROJECT_ID di-set. Membaca
 *    alamat, chain, dan saldo native yang terhubung — TIDAK ada signing
 *    dan TIDAK ada yang bisa move funds.
 * 2. Read-only inspection: type any EVM address (no installed
 *    wallet needed) — data is read live on-chain from that address.
 */
export default function WalletModal({
  open,
  current,
  onClose,
  onApply,
  onDisconnect,
}: WalletModalProps) {
  const { t } = useLanguage();
  const [input, setInput] = useState<string>(current ?? '');
  const [balances, setBalances] = useState<NativeBalance[] | null>(null);
  const [checking, setChecking] = useState(false);
  const [connectError, setConnectError] = useState('');

  const { address: connectedAddress, chainId, isConnected } = useAccount();
  const { connect, connectors, isPending } = useConnect();
  const { mask } = usePrivacy();
  const { data: connectedBalance } = useBalance({
    address: connectedAddress,
  });
  const {
    switchChain,
    isPending: isSwitching,
    error: switchError,
  } = useSwitchChain();

  useEffect(() => {
    if (open) {
      setInput(current ?? '');
      setBalances(null);
      setConnectError('');
    }
  }, [open, current]);

  const [ensState, setEnsState] = useState<{
    /** Raw input (lowercased) this resolution belongs to. */
    inputKey: string;
    name?: string;
    address?: Address;
    error?: string;
  } | null>(null);
  const trimmedInput = input.trim();
  const ensCandidate = isEnsName(trimmedInput);
  const ensForInput =
    ensState && ensState.inputKey === trimmedInput.toLowerCase()
      ? ensState
      : null;
  const ensResolved =
    ensForInput?.address && ensForInput.name
      ? { name: ensForInput.name, address: ensForInput.address }
      : null;
  const ensError = ensForInput?.error ?? '';
  const ensResolving = ensCandidate && ensForInput === null;
  /** Address the modal will apply: typed 0x, or the ENS resolution. */
  const effectiveAddress: Address | null = isAddress(trimmedInput)
    ? (trimmedInput as Address)
    : (ensResolved?.address ?? null);
  const valid = effectiveAddress !== null;

  // Resolve ENS names (debounced) so balances preview + apply work
  // exactly like a typed 0x address. State is only written from the
  // async callback; "resolving" is derived during render.
  useEffect(() => {
    if (!open || !ensCandidate) return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      void resolveAddressInput(trimmedInput).then((res) => {
        if (cancelled) return;
        setEnsState(
          res.ok && res.ensName
            ? {
                inputKey: trimmedInput.toLowerCase(),
                name: res.ensName,
                address: res.address,
              }
            : {
                inputKey: trimmedInput.toLowerCase(),
                error: res.ok ? '' : res.error,
              },
        );
      });
    }, 500);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [open, ensCandidate, trimmedInput]);

  // When the input becomes a valid address, check its native balances
  // (BSC/ETH/Base/Arbitrum/Polygon) so the user can see it is real.
  useEffect(() => {
    if (!open || !valid) {
      setBalances(null);
      return;
    }
    const address = effectiveAddress;
    if (!address) return;
    setChecking(true);
    const timer = window.setTimeout(() => {
      void fetchNativeBalances(address)
        .then((b) => setBalances(b))
        .catch(() => setBalances([]))
        .finally(() => setChecking(false));
    }, 500);
    return () => window.clearTimeout(timer);
  }, [open, valid, effectiveAddress]);

  if (!open) return null;

  const changed =
    valid &&
    !isConnected &&
    effectiveAddress !== null &&
    (current === null ||
      effectiveAddress.toLowerCase() !== current.toLowerCase());

  const injectedConnector = connectors.find((c) => c.id === 'injected');
  const wcConnector = connectors.find((c) => c.id === 'walletConnect');

  function connectInjected(): void {
    if (!injectedConnector) return;
    setConnectError('');
    try {
      connect(
        { connector: injectedConnector },
        {
          onError: () => {
            setConnectError(t('layout.walletModal.noWalletDetected'));
          },
        },
      );
    } catch {
      setConnectError(t('layout.walletModal.noWalletDetected'));
    }
  }

  return (
    <Portal>
    <div
      className="anim-fade fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label={t('layout.walletModal.aria')}
    >
      <button
        aria-label={t('common.close')}
        onClick={onClose}
        className="absolute inset-0 bg-black/75 backdrop-blur-sm"
      />
      <div className="relative max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-xl border border-line bg-[#111114] shadow-2xl shadow-black/60">
        <div className="flex items-start justify-between gap-3 border-b border-line px-5 py-4">
          <div className="min-w-0">
            <h2 className="flex items-center gap-2 text-base font-bold text-white">
              <Wallet className="h-5 w-5 shrink-0 text-accent-2" />
              {t('layout.connectWallet')}
            </h2>
            <div className="mt-1.5">
              <Badge variant="blue">
                <ShieldCheck className="h-3 w-3" />
                {t('layout.readOnlyBadge')}
              </Badge>
            </div>
          </div>
          <button
            onClick={onClose}
            aria-label={t('common.close')}
            className="rounded-lg p-2 text-muted hover:bg-surface-2 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-4 p-5">
          {isConnected && connectedAddress ? (
            <div className="rounded-lg border border-accent/30 bg-accent/10 p-3.5">
              <p className="text-xs font-semibold text-accent">
                {t('layout.walletModal.connected')}
              </p>
              <div className="mt-1">
                <CopyAddressButton address={connectedAddress} />
              </div>
              <p className="mt-1.5 text-sm text-slate-200">
                {t('layout.walletModal.chain')}{' '}
                <b className="text-white">
                  {chainIdToName(chainId) ??
                    t('layout.walletModal.chainFallback', {
                      chainId: chainId ?? '?',
                    })}
                </b>
                {connectedBalance && (
                  <>
                    {' · '}
                    {t('layout.walletModal.balance')}{' '}
                    <span className="font-mono tabular-nums text-white">
                      {mask(
                        formatUnits(
                          connectedBalance.value,
                          connectedBalance.decimals,
                        ),
                      )}{' '}
                      {connectedBalance.symbol}
                    </span>
                  </>
                )}
              </p>
              <p className="mt-1 text-xs text-muted">
                {t('layout.walletModal.readOnlyNote')}
              </p>
              <div className="mt-3">
                <p className="text-xs font-semibold text-muted">
                  {t('layout.walletModal.switchNetwork')}
                </p>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {(
                    [
                      { id: 1, label: 'Ethereum' },
                      { id: 56, label: 'BSC' },
                      { id: 8453, label: 'Base' },
                      { id: 42161, label: 'Arbitrum' },
                      { id: 137, label: 'Polygon' },
                    ] as const
                  ).map((c) => (
                    <button
                      key={c.id}
                      onClick={() => switchChain({ chainId: c.id })}
                      disabled={isSwitching || chainId === c.id}
                      className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors disabled:cursor-default ${
                        chainId === c.id
                          ? 'bg-profit/20 text-profit'
                          : 'border border-line bg-surface-2 text-slate-300 hover:text-white'
                      }`}
                    >
                      {c.label}
                    </button>
                  ))}
                </div>
                {isSwitching && (
                  <p className="mt-1.5 text-xs text-muted">
                    {t('layout.walletModal.switchingNetwork')}
                  </p>
                )}
                {switchError && (
                  <p className="mt-1.5 text-xs text-loss">
                    {t('layout.walletModal.switchFailed')}
                  </p>
                )}
              </div>
              <button
                onClick={onDisconnect}
                className="mt-3 flex items-center gap-2 rounded-lg border border-line bg-surface-2 px-4 py-2 text-sm font-semibold text-slate-300 transition-colors hover:text-white"
              >
                <LogOut className="h-4 w-4" />
                {t('layout.walletModal.disconnectWallet')}
              </button>
            </div>
          ) : (
            <div>
              <p className="mb-2 text-xs font-semibold text-muted">
                {t('layout.walletModal.realWallet')}
              </p>
              <div className="flex flex-col gap-2.5 sm:flex-row">
                <button
                  onClick={connectInjected}
                  disabled={isPending}
                  className="flex flex-1 items-center justify-center gap-2 rounded-lg bg-accent px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:brightness-110 disabled:cursor-wait disabled:opacity-60"
                >
                  <Wallet className="h-4 w-4" />
                  {isPending
                    ? t('layout.walletModal.connecting')
                    : t('layout.walletModal.connectBrowserWallet')}
                </button>
                {walletConnectEnabled && wcConnector && (
                  <button
                    onClick={() => {
                      setConnectError('');
                      connect(
                        { connector: wcConnector },
                        {
                          onError: () =>
                            setConnectError(
                              t('layout.walletModal.walletConnectFailed'),
                            ),
                        },
                      );
                    }}
                    disabled={isPending}
                    className="flex flex-1 items-center justify-center gap-2 rounded-lg border border-line bg-surface-2 px-4 py-2.5 text-sm font-semibold text-slate-300 transition-colors hover:text-white disabled:opacity-60"
                  >
                    WalletConnect
                  </button>
                )}
              </div>
              {connectError !== '' && (
                <p className="mt-2 text-xs leading-relaxed text-loss">
                  {connectError}
                </p>
              )}
              {!walletConnectEnabled && (
                <p className="mt-2 text-xs text-muted">
                  {t('layout.walletModal.walletConnectNeedsId')}
                </p>
              )}
            </div>
          )}

          <div className="flex items-center gap-3 text-xs text-muted">
            <span className="h-px flex-1 bg-line" />
            {t('layout.walletModal.orInspect')}
            <span className="h-px flex-1 bg-line" />
          </div>

          <p className="text-sm text-muted">
            {t('layout.walletModal.inspectIntroBefore')}
            <b className="text-white">
              {t('layout.walletModal.inspectIntroBold')}
            </b>
            {t('layout.walletModal.inspectIntroAfter')}
          </p>

          <button
            onClick={() => onApply(PUBLIC_WALLET_ADDRESS)}
            disabled={isConnected}
            title={t('layout.walletModal.inspectPublicTitle')}
            className="flex w-full items-center justify-center gap-2 rounded-lg border border-accent/40 bg-accent/10 px-4 py-2.5 text-sm font-semibold text-accent-2 transition-colors hover:bg-accent/20 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Eye className="h-4 w-4" />
            {t('layout.walletModal.inspectPublicButton', {
              label: PUBLIC_WALLET_LABEL,
              address: shortenAddress(PUBLIC_WALLET_ADDRESS),
            })}
          </button>

          <div>
            <label
              htmlFor="wallet-address"
              className="mb-1.5 block text-xs font-semibold text-muted"
            >
              {t('layout.walletModal.addressLabel')}
            </label>
            <input
              id="wallet-address"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              type="text"
              spellCheck={false}
              placeholder={t('layout.walletModal.addressPlaceholder')}
              disabled={isConnected}
              className="w-full rounded-lg border border-line bg-bg px-3.5 py-2.5 font-mono text-sm text-ink placeholder:text-muted focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/25 disabled:opacity-50"
            />
            {ensResolving && (
              <p className="mt-1.5 text-xs text-muted">
                {t('layout.walletModal.resolvingEnsName', {
                  name: trimmedInput,
                })}
              </p>
            )}
            {ensResolved && effectiveAddress && (
              <p className="mt-1.5 text-xs text-profit">
                {ensResolved.name} → {shortenAddress(effectiveAddress)}
              </p>
            )}
            {input.trim() !== '' && !valid && !ensResolving && (
              <p className="mt-1.5 text-xs text-loss">
                {ensError !== ''
                  ? ensError
                  : t('layout.walletModal.invalidAddress')}
              </p>
            )}
            {isConnected && (
              <p className="mt-1.5 text-xs text-muted">
                {t('layout.walletModal.realWalletConnectedNote')}
              </p>
            )}
          </div>

          {current && !isConnected && (
            <div className="rounded-lg border border-line bg-bg p-3.5">
              <p className="text-xs font-semibold text-muted">
                {t('layout.walletModal.currentlyActive')}
              </p>
              <div className="mt-1">
                <CopyAddressButton address={current} />
              </div>
            </div>
          )}

          {valid && !isConnected && (
            <div className="rounded-lg border border-line bg-bg p-3.5">
              <p className="text-xs font-semibold text-muted">
                {t('layout.walletModal.nativeBalances')}
              </p>
              {checking ? (
                <p className="mt-1.5 text-sm text-muted">
                  {t('layout.walletModal.checkingBalances')}
                </p>
              ) : balances === null ? (
                <p className="mt-1.5 text-sm text-muted">—</p>
              ) : balances.length === 0 ? (
                <p className="mt-1.5 text-sm text-muted">
                  {t('layout.walletModal.unreadableBalances')}
                </p>
              ) : (
                <ul className="mt-1.5 space-y-1 text-sm text-slate-200">
                  {balances.map((b) => (
                    <li key={b.chain} className="flex justify-between gap-3">
                      <span className="flex items-center gap-1.5">
                        <i
                          className="h-2 w-2 rounded-full"
                          style={{
                            backgroundColor: chainInfo(b.chain).color,
                          }}
                        />
                        {chainInfo(b.chain).name}
                      </span>
                      <span className="font-mono">
                        {mask(formatUnits(b.balance, 18))}{' '}
                        {chainInfo(b.chain).nativeSymbol}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          <div className="flex flex-col gap-2.5 sm:flex-row">
            <button
              onClick={() => {
                if (effectiveAddress) onApply(effectiveAddress);
              }}
              disabled={!changed}
              className="flex flex-1 items-center justify-center gap-2 rounded-lg bg-accent px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Check className="h-4 w-4" />
              {t('layout.walletModal.useThisAddress')}
            </button>
            {current && !isConnected && (
              <button
                onClick={onDisconnect}
                className="flex items-center justify-center gap-2 rounded-lg border border-line bg-surface-2 px-4 py-2.5 text-sm font-semibold text-slate-300 transition-colors hover:text-white"
              >
                <LogOut className="h-4 w-4" />
                {t('layout.walletModal.disconnect')}
              </button>
            )}
          </div>

          <p className="text-center text-xs text-muted">
            {t('layout.walletModal.storedLocally')}
          </p>
          {current && (
            <p className="text-center font-mono text-xs text-muted">
              {shortenAddress(current)}
            </p>
          )}
        </div>
      </div>
    </div>
    </Portal>
  );
}
