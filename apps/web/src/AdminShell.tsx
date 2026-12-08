import type { ReactNode } from 'react';
import './admin.css';
import { Button } from './ui/Button.tsx';
import { adminShellText, libraryText } from './ui/strings.ts';

export type AdminPage = 'usage' | 'games' | 'library' | 'data' | 'votes' | 'style' | 'feedback';
export const ADMIN_PAGES = ['usage', 'games', 'library', 'data', 'votes', 'style', 'feedback'] as const satisfies readonly AdminPage[];

/** ISK-148 (A2): the frame of every admin page: title + logout on top, the 7 tabs as a nav, the page below. */
export function AdminShell({ page, onPage, onLogout, children }: { page: AdminPage; onPage: (page: AdminPage) => void; onLogout: () => void; children: ReactNode }) {
  return (
    <main className="admin admin-shell">
      <header className="admin-shell__top">
        <h1 className="admin-shell__brand">{adminShellText.brand}</h1>
        <Button onClick={onLogout}>{adminShellText.logout}</Button>
      </header>
      <nav className="admin__nav" aria-label={adminShellText.nav}>
        {ADMIN_PAGES.map((p) => (
          <button key={p} type="button" aria-current={page === p ? 'page' : undefined} onClick={() => onPage(p)}>
            {libraryText.adminNav[p]}
          </button>
        ))}
      </nav>
      {children}
    </main>
  );
}
