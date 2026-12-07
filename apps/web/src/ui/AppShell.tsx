import { useState, type ReactNode } from 'react';
import { useCompact } from '../play/chat/useCompact.ts';

export type ShellView = 'home' | 'games' | 'style';

const ITEMS: readonly { id: ShellView; label: string }[] = [
  { id: 'home', label: 'หน้าแรก' },
  { id: 'games', label: 'เกมของฉัน' },
  { id: 'style', label: 'สไตล์ของฉัน' },
];

/**
 * The top bar of every page but the play room and admin (E1): game name on the left, the 3 views, `right` slot for buttons.
 * The app has no router, so the views are buttons. On a phone the list sits behind a menu button. `compact` forces the phone bar (gallery).
 */
export function AppShell({ view, onView, right, compact }: { view: ShellView; onView: (view: ShellView) => void; right?: ReactNode; compact?: boolean }) {
  const phone = useCompact();
  const small = compact ?? phone;
  const [open, setOpen] = useState(false);
  const list = (
    <ul className="appshell__list">
      {ITEMS.map((i) => (
        <li key={i.id}>
          <button
            type="button"
            className="appshell__link"
            aria-current={view === i.id ? 'page' : undefined}
            onClick={() => {
              setOpen(false);
              onView(i.id);
            }}
          >
            {i.label}
          </button>
        </li>
      ))}
    </ul>
  );
  return (
    <header className={small ? 'appshell appshell--compact' : 'appshell'}>
      <h1 className="appshell__brand">Isekai Chronicles</h1>
      {small ? (
        <>
          <button type="button" className="appshell__menu" aria-expanded={open} aria-controls="appshell-nav" onClick={() => setOpen((v) => !v)}>
            เมนู
          </button>
          {open && (
            <nav id="appshell-nav" aria-label="เมนูหลัก" className="appshell__nav">
              {list}
            </nav>
          )}
        </>
      ) : (
        <nav aria-label="เมนูหลัก" className="appshell__nav">
          {list}
        </nav>
      )}
      {right && <div className="appshell__right">{right}</div>}
    </header>
  );
}
