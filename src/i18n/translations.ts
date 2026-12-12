import { en as commonEn, id as commonId } from './fragments/common';
import { en as layoutEn, id as layoutId } from './fragments/layout';
import { en as appEn, id as appId } from './fragments/app';
import { en as featuresEn, id as featuresId } from './fragments/features';
import { en as miscEn, id as miscId } from './fragments/misc';

/**
 * Bilingual UI dictionary (English / Indonesian) — no external i18n
 * dependency. Strings live in per-area fragments under ./fragments;
 * each fragment types its Indonesian map as Record<keyof typeof en,
 * string>, so key parity between en/id is enforced by the compiler.
 *
 * Interpolation: values may contain {name} placeholders, filled from
 * the vars argument of t(). Web3 technical terms (APY, TVL, gwei,
 * RPC, Honeypot, Swap, Mint, Stake, Revoke, ENS, token symbols,
 * chain names) stay as-is in both languages.
 */

export type Lang = 'en' | 'id';

const en = {
  ...commonEn,
  ...layoutEn,
  ...appEn,
  ...featuresEn,
  ...miscEn,
} as const;

const id: Record<keyof typeof en, string> = {
  ...commonId,
  ...layoutId,
  ...appId,
  ...featuresId,
  ...miscId,
};

export const TRANSLATIONS = { en, id } as const;

export type TranslationKey = keyof typeof en;

export type Translator = (
  key: TranslationKey,
  vars?: Record<string, string | number>,
) => string;

/** Build a t() function bound to one language. */
export function createTranslator(lang: Lang): Translator {
  const dict: Record<string, string> = TRANSLATIONS[lang];
  const fallback: Record<string, string> = TRANSLATIONS.en;
  return (key, vars) => {
    let text = dict[key] ?? fallback[key] ?? key;
    if (vars) {
      for (const [name, value] of Object.entries(vars)) {
        text = text.split(`{${name}}`).join(String(value));
      }
    }
    return text;
  };
}

/**
 * Language persisted by LanguageProvider, readable from non-React
 * code (browser notifications, decoder findings, canvas export).
 * The provider writes it on every switch, so reading at call time
 * always reflects the active UI language.
 */
export function getStoredLang(): Lang {
  if (typeof window === 'undefined') return 'en';
  try {
    return window.localStorage.getItem('trashvault_lang_v1') === 'id'
      ? 'id'
      : 'en';
  } catch {
    return 'en';
  }
}

/** t() for non-React code, bound to the persisted language. */
export function translateStored(
  key: TranslationKey,
  vars?: Record<string, string | number>,
): string {
  return createTranslator(getStoredLang())(key, vars);
}
