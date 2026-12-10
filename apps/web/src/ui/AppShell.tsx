import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Avatar } from '../play/chat/Bubbles.tsx';
import { useCompact } from '../play/chat/useCompact.ts';
import { uiText } from './strings.ts';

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
export function AppShell({ view, onView, right, compact, member }: { view: ShellView; onView: (view: ShellView) => void; right?: ReactNode; compact?: boolean; /** ISK-169: the signed-in player (name + letter avatar) as a menu with [ออกจากเกม]; left out = nobody is in a game. */ member?: { name: string; onLeave: () => void } }) {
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
    <header role="banner" className={small ? 'appshell appshell--compact' : 'appshell'}>
      <h1 className="appshell__brand">
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2z M4 21V5" />
        </svg>
        <span>Isekai Chronicles</span>
      </h1>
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
      {member && <MemberMenu name={member.name} onLeave={member.onLeave} />}
      {right && <div className="appshell__right">{right}</div>}
    </header>
  );
}

/** The player's name + avatar; opens a small menu with [ออกจากเกม]. Esc / a tap outside closes it, Esc gives focus back to the button. */
function MemberMenu({ name, onLeave }: { name: string; onLeave: () => void }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setOpen(false);
      button.current?.focus();
    };
    const onDown = (e: MouseEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onDown);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onDown);
    };
  }, [open]);
  return (
    <div className="appshell__me" ref={box}>
      <button ref={button} type="button" className="appshell__player" aria-label={name} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        <span className="appshell__player-name">{name}</span>
        <Avatar name={name} own />
      </button>
      {open && (
        <div role="menu" aria-label={name} className="appshell__menu-pop">
          <button
            type="button"
            role="menuitem"
            className="appshell__leave"
            onClick={() => {
              setOpen(false);
              onLeave();
            }}
          >
            {uiText.shell.leave}
          </button>
        </div>
      )}
    </div>
  );
}
