import {
  Activity,
  Coins,
  Image as ImageIcon,
  LayoutDashboard,
  ShieldCheck,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useLanguage } from '../../i18n/useLanguage';
import { VIEWS } from '../../lib/router';
import type { View } from '../../types';

const VIEW_ICONS: Record<View, LucideIcon> = {
  overview: LayoutDashboard,
  crypto: Coins,
  nft: ImageIcon,
  security: ShieldCheck,
  activity: Activity,
};

interface SidebarProps {
  view: View;
  onNavigate: (view: View) => void;
}

/**
 * Slim desktop sidebar — monochrome icons + crisp labels, one quiet
 * active pill. No footer clutter: wallet switching lives in the
 * Topbar pill, Docs/Settings were placeholders.
 */
export default function Sidebar({ view, onNavigate }: SidebarProps) {
  const { t } = useLanguage();
  return (
    <aside className="fixed inset-y-0 left-0 z-50 hidden w-56 flex-col border-r border-line bg-[#09090b]/90 backdrop-blur-xl lg:flex">
      <div className="flex h-14 flex-none items-center px-5">
        <button
          onClick={() => onNavigate('overview')}
          className="flex min-w-0 items-center gap-2.5"
        >
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-accent/10 text-accent">
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="h-4.5 w-4.5"
            >
              <polygon points="12 2 21 7 21 17 12 22 3 17 3 7 12 2" />
              <polyline points="12 22 12 12" />
              <polyline points="21 7 12 12 3 7" />
            </svg>
          </span>
          <span className="whitespace-nowrap text-sm font-semibold tracking-tight text-white">
            TrashGod{' '}
            <em className="font-serif normal-case italic tracking-normal text-accent">
              Vault
            </em>
          </span>
        </button>
      </div>

      <nav
        className="flex-1 space-y-1 overflow-y-auto px-3 py-4"
        aria-label={t('layout.nav.mainNavigation')}
      >
        {VIEWS.map((v) => {
          const Icon = VIEW_ICONS[v.id];
          const active = v.id === view;
          return (
            <button
              key={v.id}
              onClick={() => onNavigate(v.id)}
              aria-current={active ? 'page' : undefined}
              className={`relative flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors duration-150 ${
                active
                  ? 'bg-accent/[0.08] text-white'
                  : 'text-muted hover:bg-surface hover:text-ink'
              }`}
            >
              {active && (
                <span className="absolute left-0 top-1/2 h-5 w-0.5 -translate-y-1/2 rounded-full bg-accent" />
              )}
              <Icon
                className={`h-4.5 w-4.5 shrink-0 ${active ? 'text-white' : 'text-muted'}`}
              />
              <span>{t(v.labelKey)}</span>
            </button>
          );
        })}
      </nav>
    </aside>
  );
}

/**
 * Minimal mobile bottom tab bar (h-14) — the only navigation on
 * small screens. Five monochrome icons + tiny labels, accent for
 * the active tab.
 */
export function MobileTabBar({
  view,
  onNavigate,
}: {
  view: View;
  onNavigate: (view: View) => void;
}) {
  const { t } = useLanguage();
  return (
    <nav
      className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t border-line bg-[#09090b]/92 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl lg:hidden"
      aria-label={t('layout.nav.mainNavigation')}
    >
      {VIEWS.map((v) => {
        const Icon = VIEW_ICONS[v.id];
        const active = v.id === view;
        return (
          <button
            key={v.id}
            onClick={() => onNavigate(v.id)}
            aria-current={active ? 'page' : undefined}
            className={`flex min-h-14 flex-col items-center justify-center gap-0.5 py-1.5 text-[10px] font-medium transition-colors duration-150 ${
              active ? 'text-accent' : 'text-muted hover:text-ink'
            }`}
          >
            <span
              className={`flex items-center justify-center rounded-full px-3 py-1 transition-colors duration-150 ${
                active ? 'bg-accent/15' : ''
              }`}
            >
              <Icon className="h-5 w-5" />
            </span>
            <span>{t(v.labelKey).split(' ')[0]}</span>
          </button>
        );
      })}
    </nav>
  );
}
