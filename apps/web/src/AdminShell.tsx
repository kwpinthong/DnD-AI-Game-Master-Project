import type { ReactNode } from 'react';
import { Button } from './ui/Button.tsx';
import { adminShellText, libraryText } from './ui/strings.ts';

export type AdminPage = 'usage' | 'games' | 'library' | 'data' | 'votes' | 'style' | 'feedback';
const PAGES = ['usage', 'games', 'library', 'data', 'votes', 'style', 'feedback'] as const satisfies readonly AdminPage[];

/** ISK-148 (A2): the frame of every admin page: title + logout on top, the 7 tabs as a nav, the page beside / below. */
export function AdminShell({ page, onPage, onLogout, children }: { page: AdminPage; onPage: (page: AdminPage) => void; onLogout: () => void; children: ReactNode }) {
  return (
    <div className="admin-shell">
      <header className="admin-shell__bar">
        <p className="admin-shell__brand">{adminShellText.brand}</p>
        <Button onClick={onLogout}>{adminShellText.logout}</Button>
      </header>
      <nav className="admin-shell__nav" aria-label={adminShellText.nav}>
        {PAGES.map((p) => (
          <button key={p} type="button" aria-current={page === p ? 'page' : undefined} onClick={() => onPage(p)}>
            {libraryText.adminNav[p]}
          </button>
        ))}
      </nav>
      <div className="admin-shell__page">{children}</div>
    </div>
  );
}
