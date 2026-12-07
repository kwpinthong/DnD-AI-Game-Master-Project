import { createElement, type ReactNode } from 'react';

/** A heading on the kit-banner frame (Trirong). `level` is the heading level, 2 by default. */
export function Banner({ level = 2, children }: { level?: 2 | 3 | 4; children: ReactNode }) {
  return <div className="banner">{createElement(`h${level}`, { className: 'banner__title' }, children)}</div>;
}

/** The kit-divider ornament between two blocks. */
export function Divider() {
  return <div role="separator" className="divider" />;
}
