// ISK-172: the admin shell as A2: top bar + left menu with Thai names (a scrolling tab bar on a phone).
import { CONTRACT_FIXTURES } from '@isekai/protocol/contract';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ADMIN_TOKEN_KEY, AdminDashboard } from '../src/AdminDashboard.tsx';
import { installMock, mockBaseUrl } from '../src/mock/install.ts';

const MENU = ['การใช้ AI', 'เกมทั้งหมด', 'ข้อมูลเกม', 'คลังความรู้', 'คลังบทพูด NPC', 'ข้อความที่ถูกกดไม่ชอบ', 'ทบทวนสำนวน', 'ฟีดแบ็ก'];
const HOUR = 3_600_000;
let uninstall: () => void;
let cell = 0;

beforeEach(() => {
  localStorage.clear();
  uninstall = installMock({ timeScale: 0.01, latencyMs: 0 });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  uninstall();
  localStorage.clear();
});

const base = () => mockBaseUrl('normal', `isk172-${++cell}`);
const session = (ms: number) => localStorage.setItem(ADMIN_TOKEN_KEY, JSON.stringify({ token: 'adm1n', expiresAt: new Date(Date.now() + ms).toISOString() }));

describe('ISK-172', () => {
  it('ISK-172_C1_menu_thai_8', async () => {
    session(5 * HOUR);
    render(<AdminDashboard apiBaseUrl={base()} />);
    const nav = await screen.findByRole('navigation', { name: 'ผู้ดูแล' });
    expect(within(nav).getAllByRole('button').map((b) => b.textContent)).toEqual(MENU);
    expect(nav.textContent).not.toContain('Learning library');
  });

  it('ISK-172_C2_library_tabs_from_menu', async () => {
    session(5 * HOUR);
    render(<AdminDashboard apiBaseUrl={base()} />);
    const nav = await screen.findByRole('navigation', { name: 'ผู้ดูแล' });
    fireEvent.click(within(nav).getByRole('button', { name: 'คลังบทพูด NPC' }));
    await screen.findByRole('heading', { name: 'คลังตัวอย่าง NPC' });
    expect(within(nav).getByRole('button', { name: 'คลังบทพูด NPC' }).getAttribute('aria-current')).toBe('page');
    expect(within(nav).getByRole('button', { name: 'คลังความรู้' }).getAttribute('aria-current')).toBeNull();

    fireEvent.click(within(nav).getByRole('button', { name: 'คลังความรู้' }));
    const first = CONTRACT_FIXTURES.LearningLibraryResponse[0]!.entries[0]!;
    await screen.findByText(first.content);
    expect(within(nav).getByRole('button', { name: 'คลังความรู้' }).getAttribute('aria-current')).toBe('page');
    expect(within(nav).getByRole('button', { name: 'คลังบทพูด NPC' }).getAttribute('aria-current')).toBeNull();
    expect(screen.queryByRole('heading', { name: 'คลังตัวอย่าง NPC' })).toBeNull();
  });

  it('ISK-172_C3_time_left_and_logout', async () => {
    session(11.5 * HOUR);
    render(<AdminDashboard apiBaseUrl={base()} />);
    const top = await screen.findByRole('banner');
    expect(within(top).getByText('เหลือ 11 ชม.')).toBeTruthy();
    cleanup();

    session(40 * 60_000);
    render(<AdminDashboard apiBaseUrl={base()} />);
    const top2 = await screen.findByRole('banner');
    expect(within(top2).getByText('เหลือ <1 ชม.')).toBeTruthy();
    expect(localStorage.getItem(ADMIN_TOKEN_KEY)).not.toBeNull();

    fireEvent.click(within(top2).getByRole('button', { name: 'ออกจากระบบ' }));
    await screen.findByLabelText('admin code');
    await waitFor(() => expect(localStorage.getItem(ADMIN_TOKEN_KEY)).toBeNull());
  });
});
