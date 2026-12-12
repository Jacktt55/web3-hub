import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';

/**
 * Renders overlays (drawers, modals, command palette) into
 * document.body so they always sit above main content, the sticky
 * header, and the sidebar — never clipped or stacked behind them.
 * The overlay roots themselves carry z-50 + the 150ms enter
 * animations (anim-fade / anim-slide-in).
 */
export default function Portal({ children }: { children: ReactNode }) {
  return createPortal(children, document.body);
}
