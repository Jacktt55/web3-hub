import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';

/** Mask shown in place of every fiat/token balance in privacy mode. */
export const PRIVACY_MASK = '••••••';

const STORAGE_KEY = 'web3hub-privacy-mode';

interface PrivacyContextValue {
  /** True when balances are masked. */
  privateMode: boolean;
  togglePrivacy: () => void;
  /** Returns the mask when privacy mode is on, otherwise the value. */
  mask: (value: string) => string;
}

const PrivacyContext = createContext<PrivacyContextValue | null>(null);

/**
 * Privacy mode — persisted in localStorage. When on, every component
 * that renders a fiat/token balance shows •••••• instead. The toggle
 * lives in the Topbar; the state is read via usePrivacy() anywhere.
 */
export function PrivacyProvider({ children }: { children: ReactNode }) {
  const [privateMode, setPrivateMode] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return window.localStorage.getItem(STORAGE_KEY) === '1';
  });

  useEffect(() => {
    window.localStorage.setItem(STORAGE_KEY, privateMode ? '1' : '0');
  }, [privateMode]);

  const togglePrivacy = useCallback(
    () => setPrivateMode((p) => !p),
    [],
  );

  const mask = useCallback(
    (value: string) => (privateMode ? PRIVACY_MASK : value),
    [privateMode],
  );

  const value = useMemo(
    () => ({ privateMode, togglePrivacy, mask }),
    [privateMode, togglePrivacy, mask],
  );

  return (
    <PrivacyContext.Provider value={value}>
      {children}
    </PrivacyContext.Provider>
  );
}

export function usePrivacy(): PrivacyContextValue {
  const ctx = useContext(PrivacyContext);
  if (!ctx) {
    throw new Error('usePrivacy must be used inside <PrivacyProvider>');
  }
  return ctx;
}
