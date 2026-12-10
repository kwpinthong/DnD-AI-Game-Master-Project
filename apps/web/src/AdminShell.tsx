import { useEffect, useState, type ReactNode } from 'react';
import './admin.css';
import { Button } from './ui/Button.tsx';
import { BUILTIN_ICON_URLS } from './ui/GameIcon.tsx';
import { MaskIcon } from './ui/MaskIcon.tsx';
import { adminShellText } from './ui/strings.ts';

export type AdminPage = 'usage' | 'games' | 'library' | 'data' | 'votes' | 'style' | 'feedback';
export const ADMIN_PAGES = ['usage', 'games', 'library', 'data', 'votes', 'style', 'feedback'] as const satisfies readonly AdminPage[];
export type LibraryTab = 'entries' | 'npc';

/** ISK-172 (A2): the menu in A2's order. The library page is two items (its two tabs), each with a built-in icon. */
const MENU: readonly { key: keyof typeof adminShellText.menu; page: AdminPage; tab?: LibraryTab; icon: string }[] = [
  { key: 'usage', page: 'usage', icon: 'fx-speed' },
  { key: 'games', page: 'games', icon: 'fx-active' },
  { key: 'data', page: 'data', icon: 'fx-passive' },
  { key: 'knowledge', page: 'library', tab: 'entries', icon: 'fx-sight' },
  { key: 'npc', page: 'library', tab: 'npc', icon: 'fx-charm' },
  { key: 'votes', page: 'votes', icon: 'fx-debuff' },
  { key: 'style', page: 'style', icon: 'fx-karma' },
  { key: 'feedback', page: 'feedback', icon: 'fx-blessing' },
];

/** Whole hours left on the admin session, rounded down (under 1 hour = 0). */
export function hoursLeft(expiresAt: string, now: number = Date.now()): number {
  return Math.max(0, Math.floor((Date.parse(expiresAt) - now) / 3_600_000));
}

function useNow(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(id);
  }, []);
  return now;
}

/** ISK-172 (A2): the frame of every admin page: full-width top bar, the menu on the left (a scrolling tab bar on a phone), the page filling the rest. */
export function AdminShell({ page, libraryTab, onPage, expiresAt, onLogout, children }: { page: AdminPage; libraryTab: LibraryTab; onPage: (page: AdminPage, libraryTab?: LibraryTab) => void; expiresAt?: string | undefined; onLogout: () => void; children: ReactNode }) {
  const now = useNow();
  return (
    <div className="admin-shell">
      <header className="admin-shell__top">
        <h1 className="admin-shell__brand">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M14 10a4 4 0 1 0-1.2 2.8L20 20M17 17l2-2" />
          </svg>
          <span>{adminShellText.brand}</span>
        </h1>
        <div className="admin-shell__me">
          {expiresAt !== undefined && <span className="chip">{adminShellText.hoursLeft(hoursLeft(expiresAt, now))}</span>}
          <Button onClick={onLogout}>{adminShellText.logout}</Button>
        </div>
      </header>
      <div className="admin-shell__body">
        <nav className="admin__nav admin-shell__nav" aria-label={adminShellText.nav}>
          {MENU.map((m) => {
            const current = m.page === 'library' ? page === 'library' && libraryTab === m.tab : page === m.page;
            const src = BUILTIN_ICON_URLS[m.icon];
            return (
              <button key={m.key} type="button" aria-current={current ? 'page' : undefined} onClick={() => onPage(m.page, m.tab)}>
                {src && <MaskIcon src={src} />}
                {adminShellText.menu[m.key]}
              </button>
            );
          })}
        </nav>
        <main className="admin admin-shell__main">{children}</main>
      </div>
    </div>
  );
}
