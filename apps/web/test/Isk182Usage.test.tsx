// ISK-182: การใช้ AI ตาม A2: แถบสรุป + การ์ดต่อเกม + การ์ดที่ล้มเหลว
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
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
  localStorage.clear();
});

const open = (scenario: string) => render(<AdminDashboard apiBaseUrl={mockBaseUrl(scenario, `u${++cell}`)} />);

describe('ISK-182', () => {
  it('ISK-182_C1_summary_bar_tokens_folded', async () => {
    open('normal');
    await screen.findByText('เรียก AI 12 ครั้ง · สำเร็จ 11 · ล้มเหลว 1 · ค่าใช้จ่าย $0.4100');
    expect(screen.queryByText('cache write')).toBeNull();
    const btn = screen.getByRole('button', { name: 'รายละเอียด token' });
    expect(btn.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(btn);
    expect(btn.getAttribute('aria-expanded')).toBe('true');
    expect(within(await screen.findByRole('table', { name: 'ยอดรวมทุกเกม (ตาราง)' })).getByText('52,000')).toBeTruthy();
    expect(screen.getByText('cache write')).toBeTruthy();
  });

  it('ISK-182_C2_per_game_card', async () => {
    open('normal');
    const card = await screen.findByRole('region', { name: 'ต่อเกม' });
    expect(within(card).getByRole('heading', { name: 'ต่อเกม' })).toBeTruthy();
    const row = within(card).getByRole('row', { name: /เมืองก่อนอุกกาบาต/ });
    expect(within(row).getByText('12')).toBeTruthy();
    const btn = within(row).getByRole('button', { name: 'เมืองก่อนอุกกาบาต' });
    expect(btn.className).not.toMatch(/\bbtn\b/);
    fireEvent.click(btn);
    expect(await screen.findByRole('region', { name: 'เกม เกมที่ลบแล้ว (g-0001)' })).toBeTruthy();
  });

  it('ISK-187_C1_usage_name_plain', async () => {
    open('normal');
    const card = await screen.findByRole('region', { name: 'ต่อเกม' });
    const btn = within(card).getByRole('button', { name: 'เมืองก่อนอุกกาบาต' });
    expect(btn.className).toMatch(/\bagames__name\b/);
    expect(btn.className).not.toMatch(/\bbtn\b/);
    fireEvent.click(btn);
    expect(await screen.findByRole('region', { name: 'เกม เกมที่ลบแล้ว (g-0001)' })).toBeTruthy();
  });

  it('ISK-187_C2_games_name_unchanged', async () => {
    cleanup();
    render(<AdminDashboard apiBaseUrl={mockBaseUrl('admin-games', `u${++cell}`)} />);
    fireEvent.click(screen.getByRole('button', { name: 'เกมทั้งหมด' }));
    const btn = await screen.findByRole('button', { name: 'เมืองก่อนอุกกาบาต' });
    expect(btn.className).toMatch(/\bagames__name\b/);
    expect(btn.className).not.toMatch(/\bbtn\b/);
    fireEvent.click(btn);
    expect(btn.getAttribute('aria-expanded')).toBe('true');
  });

  it('ISK-182_C3_failures_card_and_empty', async () => {
    open('normal');
    const card = await screen.findByRole('region', { name: 'การเรียกที่ล้มเหลว' });
    expect(within(card).getByRole('heading', { name: 'การเรียกที่ล้มเหลว' })).toBeTruthy();
    expect(within(card).getByRole('row', { name: /หมดเวลา \(timeout\) 1/ })).toBeTruthy();
    cleanup();
    open('admin-usage-empty');
    await screen.findByText('ยังไม่มีการเรียก AI');
    expect(screen.queryByText(/เรียก AI \d/)).toBeNull();
  });
});
