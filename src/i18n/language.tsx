import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { createTranslator, type Lang } from './translations';
import {
  LANG_STORAGE_KEY,
  LanguageContext,
  type LanguageContextValue,
} from './useLanguage';

function loadLang(): Lang {
  if (typeof window === 'undefined') return 'en';
  try {
    return window.localStorage.getItem(LANG_STORAGE_KEY) === 'id'
      ? 'id'
      : 'en';
  } catch {
    return 'en';
  }
}

/**
 * UI language provider — persisted in localStorage
 * (trashvault_lang_v1, default English). Switching language only
 * re-renders strings: wallet/inspected state and cached on-chain
 * data are untouched, nothing refetches. Read via useLanguage()
 * from './useLanguage'.
 */
export function LanguageProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(loadLang);

  useEffect(() => {
    try {
      window.localStorage.setItem(LANG_STORAGE_KEY, lang);
    } catch {
      // Storage full / private mode — language just doesn't persist.
    }
    document.documentElement.lang = lang === 'id' ? 'id' : 'en';
  }, [lang]);

  const setLang = useCallback((next: Lang) => setLangState(next), []);
  const t = useMemo(() => createTranslator(lang), [lang]);

  const value = useMemo<LanguageContextValue>(
    () => ({ lang, setLang, t }),
    [lang, setLang, t],
  );

  return (
    <LanguageContext.Provider value={value}>
      {children}
    </LanguageContext.Provider>
  );
}
