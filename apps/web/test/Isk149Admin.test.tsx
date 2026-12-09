// ISK-149: A3 เกมทั้งหมด (ResponsiveTable + status badge + ConfirmDialog) and the members list of one game.
import type { AdminGameRow } from '@isekai/protocol';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AdminGames } from '../src/AdminGames.tsx';

const row = (r: Partial<AdminGameRow>): AdminGameRow => ({
  id: 'g-play',
  name: 'เกมทดสอบ',
  phase: 'playing',
  endedReason: null,
  day: 4,
  period: 'EOSORIA',
  playerCount: 3,
  lastActionAt: '2026-11-23T08:00:00.000Z',
  aiUsd: 0.42,
  ...r,
});

const THREE: AdminGameRow[] = [
  row({}),
  row({ id: 'g-end', name: 'เกมจบ', phase: 'ended', endedReason: 'finale', day: 12 }),
  row({ id: 'g-closed', name: 'เกมถูกปิด', phase: 'ended', endedReason: 'closed', day: 2 }),
];

const MEMBERS = { members: [{ id: 'm-1', name: 'นก', role: 'player', hasCharacter: true, ready: true, kickedAt: null }] };

function server() {
  const posts: unknown[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const path = new URL(String(input)).pathname;
      if (init?.method === 'POST') {
        posts.push(JSON.parse(String(init.body)));
        return Response.json({ ...THREE[0]!, phase: 'ended', endedReason: 'closed' });
      }
      if (path === '/api/admin/games') return Response.json({ games: THREE });
      if (/\/members$/.test(path)) return Response.json(MEMBERS);
      return Response.json({ code: 'x', message: 'x' }, { status: 404 });
    }),
  );
  return posts;
}

function windowWidth(width: number) {
  vi.stubGlobal('matchMedia', (query: string) => {
    const max = /max-width:\s*(\d+)px/.exec(query);
    return { matches: max ? width <= Number(max[1]) : false, media: query, addEventListener: () => {}, removeEventListener: () => {} };
  });
}

const open = () => render(<AdminGames apiBaseUrl="http://api" token="t" onForbidden={() => {}} />);
const dialog = () => screen.getByRole('alertdialog');
const confirm = () => within(dialog()).getByRole('button', { name: /ยืนยันปิดเกม|กำลัง/ }) as HTMLButtonElement;
const typeName = (v: string) => fireEvent.change(within(dialog()).getByLabelText('พิมพ์ชื่อเกมเพื่อยืนยัน'), { target: { value: v } });

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('ISK-149', () => {
  it('ISK-149_C1_list_badges_members', async () => {
    server();
    open();
    const t = await screen.findByRole('table', { name: 'รายการเกม' });
    expect(screen.getAllByRole('button', { name: /^ปิดเกม / })).toHaveLength(1);
    expect([...t.querySelectorAll('.badge')].map((b) => b.textContent)).toEqual(['กำลังเล่น', 'จบแล้ว', 'ปิดโดยผู้ดูแล']);
    fireEvent.click(screen.getByRole('button', { name: 'เกมทดสอบ' }));
    const members = await screen.findByRole('table', { name: /ผู้เล่นในเกม/ });
    expect(members.classList.contains('rtable')).toBe(true);
    expect(within(members).getByRole('row', { name: /นก/ })).toBeTruthy();
  });

  it('ISK-149_C2_confirm_name_once', async () => {
    const posts = server();
    open();
    await screen.findByRole('table', { name: 'รายการเกม' });
    fireEvent.click(screen.getByRole('button', { name: 'ปิดเกม เกมทดสอบ' }));
    typeName('ผิด');
    expect(confirm().disabled).toBe(true);
    typeName('  เกมทดสอบ ');
    expect(confirm().disabled).toBe(false);
    fireEvent.click(confirm());
    fireEvent.click(confirm());
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(posts).toHaveLength(1);
  });

  it('ISK-149_C3_reason_200', async () => {
    server();
    open();
    await screen.findByRole('table', { name: 'รายการเกม' });
    fireEvent.click(screen.getByRole('button', { name: 'ปิดเกม เกมทดสอบ' }));
    fireEvent.change(within(dialog()).getByLabelText('เหตุผล (ไม่บังคับ)'), { target: { value: 'ก'.repeat(201) } });
    expect(within(dialog()).getByText('200/200')).toBeTruthy();
    expect((within(dialog()).getByLabelText('เหตุผล (ไม่บังคับ)') as HTMLTextAreaElement).value).toHaveLength(200);
  });

  it('ISK-149_C4_cards_390', async () => {
    server();
    windowWidth(390);
    open();
    const list = await screen.findByRole('list', { name: 'รายการเกม' });
    expect(list.querySelectorAll('li')).toHaveLength(3);
    expect(within(list.querySelectorAll('li')[0] as HTMLElement).getByRole('button', { name: 'ปิดเกม เกมทดสอบ' })).toBeTruthy();
    expect(screen.getAllByRole('button', { name: /^ปิดเกม / })).toHaveLength(1);
  });
});
