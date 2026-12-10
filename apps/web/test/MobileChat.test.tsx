// GEN-123: the Play page on a phone (< 768): which layout, the info sheet and the device back button, the action bar's icons, the CSS rules.
import { RoomState } from '@isekai/protocol';
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor, within } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { useRef, useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ActionBar, EMPTY_DRAFT } from '../src/play/chat/ActionBar.tsx';
import { MobileLayout } from '../src/play/chat/MobileLayout.tsx';
import { COMPACT_QUERY, useCompact } from '../src/play/chat/useCompact.ts';
import { useInfoSheet } from '../src/play/chat/useInfoSheet.ts';
import { CONTRACT_FIXTURES } from '@isekai/protocol/contract';

const here = dirname(fileURLToPath(import.meta.url));
const css = (file: string) => readFileSync(join(here, '..', 'src', 'play', file), 'utf8').replace(/\r\n/g, '\n').replace(/\/\*[\s\S]*?\*\//g, '');
const rule = (source: string, selector: string) => new RegExp(`(?:^|[}\\s])${selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\{([^}]*)\\}`).exec(source)?.[1] ?? '';

/** A matchMedia that the test can flip, like a window that is resized. */
function fakeMedia(width: number) {
  const listeners = new Set<() => void>();
  const state = { width };
  const matches = () => state.width < 768;
  vi.stubGlobal('matchMedia', (query: string) => ({
    get matches() {
      return query === COMPACT_QUERY && matches();
    },
    addEventListener: (_: string, fn: () => void) => listeners.add(fn),
    removeEventListener: (_: string, fn: () => void) => listeners.delete(fn),
  }));
  return (next: number) => {
    state.width = next;
    act(() => listeners.forEach((fn) => fn()));
  };
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.history.replaceState(null, '');
});

describe('C6 one rule: phone layout under 768, desktop frame from 768 up', () => {
  it('the query is max-width 767.98px (so 768 is desktop) and follows the window', () => {
    expect(COMPACT_QUERY).toBe('(max-width: 767.98px)');
    const resize = fakeMedia(390);
    const { result } = renderHook(() => useCompact());
    expect(result.current).toBe(true);
    resize(768);
    expect(result.current).toBe(false);
    resize(767);
    expect(result.current).toBe(true);
  });

  it('a browser without matchMedia gets the desktop frame', () => {
    vi.stubGlobal('matchMedia', undefined);
    expect(renderHook(() => useCompact()).result.current).toBe(false);
  });
});

describe('C3 the info sheet and the device back button', () => {
  it('open pushes one history entry; the back button closes; the close button pops it again', async () => {
    const { result } = renderHook(() => useInfoSheet());
    const before = window.history.length;
    act(() => result.current.show('self'));
    expect(result.current.tab).toBe('self');
    expect(window.history.length).toBe(before + 1);

    act(() => window.history.back());
    await waitFor(() => expect(result.current.tab).toBeNull());

    act(() => result.current.show('bag'));
    expect(result.current.tab).toBe('bag');
    act(() => result.current.close());
    await waitFor(() => expect(result.current.tab).toBeNull());
    expect(window.history.state?.v3Sheet).toBeFalsy();
  });

  it('changing tab inside the sheet adds no entry', () => {
    const { result } = renderHook(() => useInfoSheet());
    act(() => result.current.show('self'));
    const length = window.history.length;
    act(() => result.current.show('people'));
    expect(result.current.tab).toBe('people');
    expect(window.history.length).toBe(length);
  });

  it('closing with no entry of ours on top (a reload) still closes', () => {
    const { result } = renderHook(() => useInfoSheet());
    act(() => result.current.show('self'));
    window.history.replaceState(null, '');
    act(() => result.current.close());
    expect(result.current.tab).toBeNull();
  });
});

/** ISK-178: the phone frame with its ☰ menu wired to a button, as PlayRoom does. */
function Phone({ onMap }: { onMap?: () => void }) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const none = () => {};
  return (
    <>
      <button ref={trigger} type="button" onClick={() => setOpen(true)}>
        เมนู
      </button>
      <MobileLayout hud={<div>HUD</div>} feed={<p>feed</p>} actions={<form aria-label="bar" />} panel={(tab) => <p>panel {tab}</p>} {...(onMap ? { onMap } : {})} menu={{ open, onClose: () => setOpen(false), trigger, actions: { onHistory: none, onBack: none, onGameList: none, onFeedback: none } }} />
    </>
  );
}

const room = RoomState.parse(CONTRACT_FIXTURES.RoomState[0]);
const baseBar = { room, seenBy: 3, draft: EMPTY_DRAFT, setDraft: () => {}, problem: undefined, sending: false, onSend: () => {}, onRetry: () => {} };

describe('C2 action bar on a phone (ISK-188: the desktop bar, without [ใช้สกิล])', () => {
  it('the phone bar has [ประเภท] with all eight words and no icon row, [อื่นๆ] or checkbox', () => {
    render(<ActionBar {...baseBar} compact />);
    expect(screen.getByRole('button', { name: 'การกระทำลับ' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'อื่นๆ' })).toBeNull();
    expect(screen.queryByRole('checkbox')).toBeNull();
    expect(screen.queryByRole('button', { name: 'ใช้สกิล' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'ประเภท' }));
    expect(within(screen.getByRole('menu')).getAllByRole('menuitem')).toHaveLength(8);
  });

  it('the desktop bar has [ใช้สกิล] too', () => {
    render(<ActionBar {...baseBar} />);
    expect(screen.getByRole('button', { name: 'ใช้สกิล' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'ประเภท' }));
    expect(screen.getByRole('menuitem', { name: 'สังเกต' }).textContent).toContain('สังเกต');
  });
});

describe('C3 MobileLayout: the ☰ menu opens a sheet', () => {
  const layout = () => render(<Phone />);
  const menu = () => fireEvent.click(screen.getByRole('button', { name: 'เมนู' }));

  it('สถานที่ opens the sheet with that panel; ปิด and the back button close it', async () => {
    layout();
    menu();
    const list = screen.getByRole('dialog', { name: 'เมนู' });
    expect(within(within(list).getByRole('navigation', { name: 'เมนู' })).getAllByRole('button').map((b) => b.textContent).slice(0, 3)).toEqual(['สถานที่', 'กระเป๋า', 'คนรอบตัว']);
    expect(screen.queryByRole('dialog', { name: 'แผงข้อมูล' })).toBeNull();

    fireEvent.click(within(list).getByRole('button', { name: 'สถานที่' }));
    const sheet = screen.getByRole('dialog', { name: 'แผงข้อมูล' });
    expect(within(sheet).getByText('panel place')).toBeTruthy();

    fireEvent.click(within(sheet).getByRole('button', { name: 'ปิด' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'แผงข้อมูล' })).toBeNull());

    menu();
    fireEvent.click(within(screen.getByRole('dialog', { name: 'เมนู' })).getByRole('button', { name: 'กระเป๋า' }));
    expect(screen.getByText('panel bag')).toBeTruthy();
    act(() => window.history.back());
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'แผงข้อมูล' })).toBeNull());
  });

  it('the sheet has its own four tabs to move between panels', () => {
    layout();
    menu();
    fireEvent.click(within(screen.getByRole('dialog', { name: 'เมนู' })).getByRole('button', { name: 'สถานที่' }));
    const sheet = screen.getByRole('dialog', { name: 'แผงข้อมูล' });
    fireEvent.click(within(sheet).getByRole('tab', { name: 'คนรอบตัว' }));
    expect(within(sheet).getByText('panel people')).toBeTruthy();
  });
});

describe('C1 / C4 / C5 the phone CSS (measured in Chrome too; jsdom has no layout)', () => {
  const chat = css('chat/chat.css');
  const phone = chat.slice(chat.indexOf('@container play (max-width: 767.98px)'));

  it('there is one phone block under 768 and the desktop block is not the old stack-only one', () => {
    expect(chat).toContain('@container play (max-width: 767.98px)');
    expect(chat).not.toContain('max-width: 959.98px');
  });

  it('bubbles are at most 78% wide', () => {
    expect(rule(phone, '.chat-col')).toMatch(/max-width:\s*78%/);
  });

  it('the frame follows the visible viewport and keeps clear of the home bar; nothing is fixed', () => {
    const frame = rule(chat, '.v3m');
    expect(frame).toMatch(/height:\s*100%/);
    expect(chat).toMatch(/env\(safe-area-inset-bottom/);
    expect(chat).not.toMatch(/position:\s*fixed/);
    expect(chat).toMatch(/overflow-x:\s*hidden/);
  });

  it('every phone button is at least 44 high', () => {
    expect(rule(chat, '.play .chat-tools__btn')).toMatch(/min-height:\s*44px/);
    expect(rule(chat, '.play .chat-menu__item')).toMatch(/min-height:\s*44px/);
    expect(rule(chat, '.v3m-menu__item')).toMatch(/min-height:\s*(4[4-9]|[5-9]\d)px/);
    expect(rule(chat, '.play .v3m-sheet__close')).toMatch(/min-height:\s*44px/);
  });

  it('colours come from tokens only', () => {
    expect(chat).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(chat).not.toMatch(/rgba?\(/);
  });
});
