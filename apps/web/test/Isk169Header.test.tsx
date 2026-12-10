// ISK-169: the app header (E1): brand with icon, the signed-in player's name + avatar as a menu with "ออกจากเกม"; no "เข้าเกมแล้ว" bar.
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../src/App.tsx';
import { MOCK_TOKEN, installMock, mockBaseUrl } from '../src/mock/install.ts';
import { loadKnownTokens, rememberSession, saveToken, TOKEN_KEY } from '../src/session.ts';

let restore: (() => void) | undefined;
const header = () => screen.getByRole('banner');

function boot(scenario: 'lobby' | 'guest', opts: { token?: boolean } = {}) {
  restore = installMock();
  if (opts.token ?? scenario !== 'guest') {
    saveToken(MOCK_TOKEN);
    rememberSession({ token: MOCK_TOKEN });
  }
  render(<App apiBaseUrl={mockBaseUrl(scenario, 'isk169')} />);
}

beforeEach(() => localStorage.clear());
afterEach(() => {
  cleanup();
  restore?.();
  restore = undefined;
  vi.unstubAllGlobals();
  localStorage.clear();
});

describe('ISK-169 header', () => {
  it('ISK-169_C1_header_has_player_button', async () => {
    boot('lobby');
    const btn = await within(await screen.findByRole('banner')).findByRole('button', { name: 'นก' });
    expect(btn.textContent).toContain('นก');
    expect(btn.textContent).toContain('น'); // the avatar letter
    expect(btn.querySelector('.chat-avatar')).not.toBeNull();
    expect(screen.queryByText(/เข้าเกมแล้ว/)).toBeNull();
  });

  it('ISK-169_C2_leave_from_menu', async () => {
    boot('lobby');
    const btn = await within(await screen.findByRole('banner')).findByRole('button', { name: 'นก' });
    const before = loadKnownTokens();
    expect(before).toContain(MOCK_TOKEN);
    expect(localStorage.getItem(TOKEN_KEY)).toBe(MOCK_TOKEN);
    fireEvent.click(btn);
    expect(btn.getAttribute('aria-expanded')).toBe('true');
    fireEvent.click(screen.getByRole('menuitem', { name: 'ออกจากเกม' }));
    expect(localStorage.getItem(TOKEN_KEY)).toBeNull();
    expect(await screen.findByLabelText('โค้ดเกม')).toBeTruthy();
    expect(loadKnownTokens()).toContain(MOCK_TOKEN);
    expect(loadKnownTokens()).toHaveLength(before.length);
    expect(within(header()).queryByRole('button', { name: 'นก' })).toBeNull();
  });

  it('ISK-169_C3_guest_has_icon_no_player', async () => {
    boot('guest');
    expect(await screen.findByLabelText('โค้ดเกม')).toBeTruthy();
    const h = within(header()).getByRole('heading', { name: 'Isekai Chronicles' });
    expect(h.querySelector('svg')).not.toBeNull();
    expect(within(header()).queryByRole('button', { name: /นก/ })).toBeNull();
    expect(within(header()).queryByRole('button', { name: 'ออกจากเกม' })).toBeNull();
    expect(within(header()).queryByRole('menuitem')).toBeNull();
  });

  it('ISK-169_C4_compact_avatar_next_to_menu_and_escape', async () => {
    vi.stubGlobal('matchMedia', (q: string) => ({ matches: q.includes('max-width'), addEventListener() {}, removeEventListener() {} }));
    boot('lobby');
    const btn = await within(await screen.findByRole('banner')).findByRole('button', { name: 'นก' });
    expect(within(header()).getByRole('button', { name: /เมนู/ })).toBeTruthy();
    fireEvent.click(btn);
    expect(screen.getByRole('menuitem', { name: 'ออกจากเกม' })).toBeTruthy();
    act(() => {
      fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });
    });
    await waitFor(() => expect(screen.queryByRole('menuitem', { name: 'ออกจากเกม' })).toBeNull());
    expect(btn.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(btn);
  });

  it('ISK-169_C6_dead_token_shows_no_player', async () => {
    boot('guest', { token: true });
    expect(localStorage.getItem(TOKEN_KEY)).toBe(MOCK_TOKEN); // the step really happened: a token was stored
    expect(await screen.findByLabelText('โค้ดเกม')).toBeTruthy(); // /api/me answered 401 -> join form
    expect(within(header()).queryByRole('button', { name: /นก/ })).toBeNull();
    expect(screen.queryByText(/เข้าเกมแล้ว/)).toBeNull();
  });
});
