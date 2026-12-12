import type { TranslationKey } from '../i18n/translations';
import type { View } from '../types';

/**
 * Client-side view router — no external router dependency.
 * Views are plain state in App; this module is the single source of
 * truth for view ids and their label/description translation keys
 * (strings live in src/i18n/fragments/layout.ts).
 */
export interface ViewMeta {
  id: View;
  /** Sidebar label translation key. */
  labelKey: TranslationKey;
  /** Short description translation key (topbar / palette hint). */
  descriptionKey: TranslationKey;
}

export const VIEWS: readonly ViewMeta[] = [
  {
    id: 'overview',
    labelKey: 'layout.nav.overview',
    descriptionKey: 'layout.nav.overviewDesc',
  },
  {
    id: 'crypto',
    labelKey: 'layout.nav.crypto',
    descriptionKey: 'layout.nav.cryptoDesc',
  },
  {
    id: 'nft',
    labelKey: 'layout.nav.nft',
    descriptionKey: 'layout.nav.nftDesc',
  },
  {
    id: 'security',
    labelKey: 'layout.nav.security',
    descriptionKey: 'layout.nav.securityDesc',
  },
  {
    id: 'activity',
    labelKey: 'layout.nav.activity',
    descriptionKey: 'layout.nav.activityDesc',
  },
] as const;

export function getViewMeta(view: View): ViewMeta {
  return VIEWS.find((v) => v.id === view) ?? VIEWS[0];
}
