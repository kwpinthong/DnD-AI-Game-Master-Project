// ISK-137: the home (E1), join, and เกมของฉัน (E3) cases. App / JoinForm / MyGames run on the mock layer.
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../src/App.tsx';
import { JoinForm } from '../src/JoinForm.tsx';
import { MyGames } from '../src/MyGames.tsx';
import { installMock, mockBaseUrl } from '../src/mock/install.ts';
import { MY_GAMES } from '../src/mock/scenarios.ts';

let uninstall: (() => void) | undefined;
let cell = 0;

beforeEach(() => localStorage.clear());
afterEach(() => {
  cleanup();
  uninstall?.();
  uninstall = undefined;
  vi.unstubAllGlobals();
  localStorage.clear();
});

/** The mock layer with every request counted by path. */
function mock(scenario: string) {
  uninstall = installMock({ timeScale: 0.01, latencyMs: 0 });
  const inner = globalThis.fetch;
  const spy = vi.fn((input: RequestInfo | URL, init?: RequestInit) => inner(input, init));
  vi.stubGlobal('fetch', spy);
  const url = mockBaseUrl(scenario, `c${++cell}`);
  const calls = (path: string) => spy.mock.calls.filter(([u]) => String(u).includes(path)).length;
  return { url, calls };
}

const DAY = 86_400_000;
const ago = (ms: number) => new Date(Date.now() - ms).toISOString();

describe('ISK-137', () => {
  it('ISK-137_C1_home has create + join buttons and no dev text', async () => {
    const { url } = mock('normal');
    render(<App apiBaseUrl={url} />);
    expect(await screen.findByRole('button', { name: 'สร้างเกม' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'เข้าร่วมเกม' })).toBeTruthy();
    await waitFor(() => expect(screen.queryByRole('status')).toBeNull());
    expect(document.body.textContent).not.toContain('Server:');
    expect(document.body.textContent).not.toContain('database connected');
  });

  it('ISK-137_C2_server down shows ErrorState + retry; checking shows Skeleton', async () => {
    const down = mock('home-server-down');
    render(<App apiBaseUrl={down.url} />);
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toMatch(/ต่อ.*ไม่ได้/);
    expect(down.calls('/health')).toBe(1);
    fireEvent.click(screen.getByRole('button', { name: 'ลองใหม่' }));
    await waitFor(() => expect(down.calls('/health')).toBe(2));
    await screen.findByRole('alert');
    expect(down.calls('/health')).toBe(2);
    cleanup();
    uninstall?.();

    const wait = mock('home-checking');
    render(<App apiBaseUrl={wait.url} />);
    expect(await screen.findByRole('status')).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('ISK-137_C3_join: error under the empty field, button off, then joins once', async () => {
    const { url, calls } = mock('guest');
    render(<JoinForm apiBaseUrl={url} onJoined={vi.fn()} />);
    const code = screen.getByLabelText('โค้ดเกม');
    fireEvent.blur(code);
    const error = await screen.findByText(/โค้ด/, { selector: '.field-error' });
    expect(code.getAttribute('aria-describedby')).toContain(error.id);
    const join = screen.getByRole('button', { name: 'เข้าร่วม' }) as HTMLButtonElement;
    expect(join.disabled).toBe(true);
    expect(calls('/api/join')).toBe(0);

    fireEvent.change(code, { target: { value: 'K7Q2MX' } });
    fireEvent.change(screen.getByLabelText('ชื่อผู้เล่น'), { target: { value: 'นก' } });
    fireEvent.change(screen.getByLabelText('PIN'), { target: { value: '1234' } });
    await waitFor(() => expect((screen.getByRole('button', { name: 'เข้าร่วม' }) as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(screen.getByRole('button', { name: 'เข้าร่วม' }));
    await waitFor(() => expect(calls('/api/join')).toBe(1));
  });

  it('ISK-137_C4_my games: cards with labels, last played, buttons; empty has create button', async () => {
    const { url } = mock('my-games');
    const rows = [
      { ...MY_GAMES.playing, lastSeen: ago(3 * DAY) },
      { ...MY_GAMES.ended, lastSeen: ago(2 * 3600_000) },
      { ...MY_GAMES.closed },
    ];
    render(<MyGames apiBaseUrl={url} sessions={rows} onOpen={vi.fn()} />);
    const cards = await screen.findAllByRole('listitem');
    expect(cards).toHaveLength(3);
    await within(cards[0]!).findByText(/^กำลังเล่น/);
    await within(cards[1]!).findByText(/^จบแล้ว/);
    await within(cards[2]!).findByText(/^ปิดโดยผู้ดูแล/);
    expect(within(cards[0]!).getByText('เล่นล่าสุด 3 วันก่อน')).toBeTruthy();
    expect(within(cards[1]!).getByText('เล่นล่าสุด 2 ชม.ก่อน')).toBeTruthy();
    expect(within(cards[0]!).getByRole('button', { name: 'เข้าเกม' })).toBeTruthy();
    expect(within(cards[1]!).getByRole('button', { name: 'ดูสรุป' })).toBeTruthy();
    expect(within(cards[1]!).queryByRole('button', { name: 'เข้าเกม' })).toBeNull();

    cleanup();
    render(<MyGames apiBaseUrl={url} sessions={[]} onOpen={vi.fn()} />);
    expect(screen.getByRole('button', { name: 'สร้างเกม' })).toBeTruthy();
    expect(screen.queryAllByRole('listitem')).toHaveLength(0);
  });

  it('ISK-137_C5_my games: one card fails, the rest still show', async () => {
    const { url } = mock('my-games');
    render(<MyGames apiBaseUrl={url} sessions={[MY_GAMES.offline, MY_GAMES.playing, MY_GAMES.lobby]} onOpen={vi.fn()} />);
    const cards = await screen.findAllByRole('listitem');
    expect(cards).toHaveLength(3);
    expect((await within(cards[0]!).findByRole('alert')).textContent).toMatch(/ไม่ได้/);
    await within(cards[1]!).findByText(/^กำลังเล่น/);
    await within(cards[2]!).findByText('รอเริ่ม');
    expect(within(cards[1]!).queryByRole('alert')).toBeNull();
    expect(within(cards[1]!).getByRole('button', { name: 'เข้าเกม' })).toBeTruthy();
    expect(within(cards[2]!).getByRole('button', { name: 'เข้าเกม' })).toBeTruthy();
  });
});
