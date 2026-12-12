import { createContext, useContext } from 'react';
import type { Lang, Translator } from './translations';

export const LANG_STORAGE_KEY = 'trashvault_lang_v1';

export interface LanguageContextValue {
  lang: Lang;
  setLang: (lang: Lang) => void;
  t: Translator;
}

export const LanguageContext =
  createContext<LanguageContextValue | null>(null);

export function useLanguage(): LanguageContextValue {
  const ctx = useContext(LanguageContext);
  if (!ctx) {
    throw new Error('useLanguage must be used inside <LanguageProvider>');
  }
  return ctx;
}
