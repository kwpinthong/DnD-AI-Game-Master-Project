// ISK-183: เกมทั้งหมดตาม A3 + การ์ดมือถือ M3
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ADMIN_TOKEN_KEY, AdminDashboard } from '../src/AdminDashboard.tsx';
import { installMock, mockBaseUrl } from '../src/mock/install.ts';

let uninstall: () => void;
let cell = 0;

beforeEach(() => {
  uninstall = installMock({ timeScale: 0.01, latencyMs: 0 });
  localStorage.setItem(ADMIN_TOKEN_KEY, JSON.stringify({ token: 'adm1n', expiresAt: new Date(Date.now() + 3600_000).toISOString() }));
});
afterEach(() => {
  cleanup();
  uninstall();
  vi.unstubAllGlobals();
  localStorage.clear();
});

function compact() {
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('767.98'), media: query, addEventListener: () => {}, removeEventListener: () => {} }));
}

async function open() {
  render(<AdminDashboard apiBaseUrl={mockBaseUrl('admin-games', `g${++cell}`)} />);
  fireEvent.click(screen.getByRole('button', { name: 'เกมทั้งหมด' }));
  await screen.findByRole('button', { name: 'เมืองก่อนอุกกาบาต' });
}

const MET = 'เมืองก่อนอุกกาบาต';

describe('ISK-183', () => {
  it('ISK-183_C1_desktop_row_buttons', async () => {
    await open();
    const row = screen.getByRole('row', { name: new RegExp(MET) });
    expect(within(row).getByRole('button', { name: `ปิดเกม ${MET}` }).className).toMatch(/\bbtn--sm\b/);
    expect(within(row).getByRole('button', { name: `ดูความจำผู้เล่น ${MET}` }).className).toMatch(/\bbtn--sm\b/);
    expect(screen.queryByRole('button', { name: 'ปิดเกม คืนจันทราโลหิต' })).toBeNull();
    expect(within(row).getByRole('button', { name: MET }).className).not.toMatch(/\bbtn\b/);
  });

  it('ISK-183_C2_name_opens_members', async () => {
    await open();
    const name = screen.getByRole('button', { name: MET });
    fireEvent.click(name);
    expect(name.getAttribute('aria-expanded')).toBe('true');
    expect(await screen.findByRole('table', { name: /ผู้เล่นในเกม/ })).toBeTruthy();
    fireEvent.click(name);
    expect(name.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByRole('table', { name: /ผู้เล่นในเกม/ })).toBeNull();
  });

  it('ISK-183_C3_compact_cards', async () => {
    compact();
    await open();
    expect(screen.queryByText('วันในเกม')).toBeNull();
    const card = (n: string) => screen.getByRole('button', { name: n }).closest('li') as HTMLElement;
    expect(within(card(MET)).getByText('กำลังเล่น')).toBeTruthy();
    expect(within(card(MET)).getByText('วันที่ 4 · 3 คน · $0.42')).toBeTruthy();
    expect(within(card('ห้องรอวันหยุด')).getByText('2 คน · $0.00')).toBeTruthy();
    expect(within(card('คืนจันทราโลหิต')).queryByRole('button', { name: /^ปิดเกม/ })).toBeNull();
  });

  for (const mode of ['desktop', 'compact']) {
    it(`ISK-183_C4_close_${mode}`, async () => {
      if (mode === 'compact') compact();
      await open();
      fireEvent.click(screen.getByRole('button', { name: `ปิดเกม ${MET}` }));
      const dlg = screen.getByRole('alertdialog');
      fireEvent.change(within(dlg).getByLabelText('พิมพ์ชื่อเกมเพื่อยืนยัน'), { target: { value: MET } });
      fireEvent.change(within(dlg).getByLabelText('เหตุผล (ไม่บังคับ)'), { target: { value: 'ปิดปรับปรุง' } });
      fireEvent.click(within(dlg).getByRole('button', { name: 'ยืนยันปิดเกม' }));
      await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
      const holder = screen.getByRole('button', { name: MET }).closest(mode === 'compact' ? 'li' : 'tr') as HTMLElement;
      expect(within(holder).getByText('ปิดโดยผู้ดูแล')).toBeTruthy();
      expect(within(holder).queryByRole('button', { name: /^ปิดเกม/ })).toBeNull();
    });
  }
});
