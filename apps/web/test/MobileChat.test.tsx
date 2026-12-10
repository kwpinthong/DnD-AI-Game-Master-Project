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

describe('C2 action bar on a phone (GEN-134: four icons from the mockup + อื่นๆ)', () => {
  const ROW = ['พูดคุย', 'สังเกต', 'ลอบเร้น', 'พัก'];
  const REST = ['สืบค้น', 'โจมตี', 'ป้องกัน', 'สวด'];

  it('GEN-134 C1/C2: four icon buttons with only an aria-label, and อื่นๆ that lists the other four with words', () => {
    render(<ActionBar {...baseBar} compact />);
    const row = screen.getByRole('group', { name: 'แถบ action' });
    const icons = within(row).getAllByRole('button');
    // 4 words + the อื่นๆ button: 4 x 44 + อื่นๆ fits 390 with no sideways scroll
    expect(icons.map((b) => b.getAttribute('aria-label') ?? b.textContent)).toEqual([...ROW, 'อื่นๆ']);
    for (const word of ROW) {
      const btn = within(row).getByRole('button', { name: word });
      expect(btn.getAttribute('aria-label')).toBe(word);
      expect(btn.textContent).toBe('');
    }
    const more = screen.getByRole('button', { name: 'อื่นๆ' });
    expect(more.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByRole('group', { name: 'การกระทำทั้งหมด' })).toBeNull();

    fireEvent.click(more);
    const list = screen.getByRole('group', { name: 'การกระทำทั้งหมด' });
    for (const word of REST) expect(within(list).getByRole('button', { name: word }).textContent).toContain(word);
    for (const word of ROW) expect(within(list).queryByRole('button', { name: word })).toBeNull();
  });

  it('GEN-134: the place chips are in the อื่นๆ list, not the icon row', () => {
    const chip = { id: 'inn_rest', label: 'พัก (5 เหรียญ)', costCoins: 5, usesLeftToday: null, blocked: null } as const;
    render(<ActionBar {...baseBar} room={{ ...room, you: { ...room.you, placeActions: [chip] } }} compact />);
    expect(within(screen.getByRole('group', { name: 'แถบ action' })).queryByRole('button', { name: chip.label })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'อื่นๆ' }));
    expect(within(screen.getByRole('group', { name: 'การกระทำทั้งหมด' })).getByRole('button', { name: chip.label })).toBeTruthy();
  });

  it('GEN-134: Escape closes the อื่นๆ list and focus goes back to อื่นๆ', () => {
    render(<ActionBar {...baseBar} compact />);
    const more = screen.getByRole('button', { name: 'อื่นๆ' });
    fireEvent.click(more);
    const list = screen.getByRole('group', { name: 'การกระทำทั้งหมด' });
    const first = within(list).getByRole('button', { name: 'สืบค้น' });
    first.focus();
    fireEvent.keyDown(first, { key: 'Escape' });
    expect(screen.queryByRole('group', { name: 'การกระทำทั้งหมด' })).toBeNull();
    expect(more.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(more);
  });

  it('a word in the list prefills the box and closes the list', () => {
    const setDraft = vi.fn();
    render(<ActionBar {...baseBar} setDraft={setDraft} compact />);
    fireEvent.click(screen.getByRole('button', { name: 'อื่นๆ' }));
    fireEvent.click(within(screen.getByRole('group', { name: 'การกระทำทั้งหมด' })).getByRole('button', { name: 'สืบค้น' }));
    expect(setDraft).toHaveBeenCalledWith(expect.objectContaining({ text: 'สืบค้น' }));
    expect(screen.queryByRole('group', { name: 'การกระทำทั้งหมด' })).toBeNull();
    expect(screen.getByRole('button', { name: 'อื่นๆ' }).getAttribute('aria-expanded')).toBe('false');
  });

  it('the desktop bar is unchanged: words on the buttons, no อื่นๆ', () => {
    render(<ActionBar {...baseBar} />);
    expect(screen.queryByRole('button', { name: 'อื่นๆ' })).toBeNull();
    // ISK-177: the words are in the [ประเภท] menu now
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

  it('GEN-134 C1: the phone icon row does not scroll sideways (four icons + อื่นๆ fit 390)', () => {
    expect(chat).not.toContain('.chat-quick__scroll');
    expect(rule(chat, '.chat-quick--icons')).not.toMatch(/overflow-x:\s*(auto|scroll)/);
    expect(rule(chat, '.play .chat-quick__more')).toMatch(/min-width:\s*44px/);
  });

  it('every phone button is at least 44 x 44; the icon buttons are exactly that', () => {
    expect(rule(chat, '.play .chat-quick__btn--icon')).toMatch(/width:\s*44px/);
    expect(rule(chat, '.play .chat-quick__btn--icon')).toMatch(/height:\s*44px/);
    expect(rule(chat, '.v3m-menu__item')).toMatch(/min-height:\s*(4[4-9]|[5-9]\d)px/);
    expect(rule(chat, '.play .v3m-sheet__close')).toMatch(/min-height:\s*44px/);
  });

  it('colours come from tokens only', () => {
    expect(chat).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(chat).not.toMatch(/rgba?\(/);
  });
});
