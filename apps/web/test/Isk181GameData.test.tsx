import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { GameDataEditor } from '../src/GameDataEditor.tsx';

// ISK-181: the game-data page on a phone looks like mockup M3 (set dropdown, one card per row, full-screen form).

type Row = Record<string, unknown>;
const ABILITY: Row = { name: 'The First Light', rank: 'F', alignment: 'Neutral', category: 'แสง', triggerType: 'Active', dailyLimit: 0, effects: [], matchVerbTags: [], matchTargetTags: [], note: '' };
const TEST_SKILL: Row = { ...ABILITY, name: 'สกิลทดสอบ', rank: 'E' };
const STATUS: Row = { name: 'พิษ', kind: 'debuff', description: 'เสียเลือด', sources: [] };

const summary = (name: string, canUndo = false) => ({ name, file: `${name.toLowerCase()}.json`, records: 1, updatedAt: '2026-11-22T12:00:00.000Z', canUndo });
function fakeServer(sets: Record<string, Row[]>) {
  const puts: { name: string; value: Row[] }[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith('/api/admin/game-data')) return Response.json({ sets: Object.keys(sets).map((n) => summary(n)) });
      if (url.endsWith('/api/admin/game-data-audit')) return Response.json({ entries: [] });
      const name = /game-data\/(\w+)/.exec(url)?.[1];
      if (!name) return Response.json({});
      if (init?.method === 'PUT') {
        const value = (JSON.parse(String(init.body)) as { value: Row[] }).value;
        puts.push({ name, value });
        sets[name] = value;
      }
      return Response.json({ set: summary(name, puts.length > 0), value: sets[name] });
    }),
  );
  vi.stubGlobal('matchMedia', (q: string) => ({ matches: true, media: q, addEventListener: () => {}, removeEventListener: () => {} }));
  return { puts };
}
const mount = () => render(<GameDataEditor apiBaseUrl="" token="adm-1" onForbidden={() => {}} />);
async function openAbility() {
  fireEvent.change(await screen.findByRole('combobox', { name: 'ชุดข้อมูลเกม' }), { target: { value: 'Ability' } });
  return screen.findByRole('list', { name: 'ตาราง Ability' });
}

describe('game-data page on a phone M3 (ISK-181)', () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('ISK-181_C1_set_dropdown', async () => {
    fakeServer({ Ability: [ABILITY, TEST_SKILL], Status: [STATUS] });
    mount();
    const select = await screen.findByRole('combobox', { name: 'ชุดข้อมูลเกม' });
    expect(within(select).getByRole('option', { name: 'ความสามารถ (1)' })).toBeTruthy();
    expect(within(select).getByRole('option', { name: 'สถานะ (1)' })).toBeTruthy();
    expect(screen.queryByRole('navigation', { name: 'ชุดข้อมูลเกม' })).toBeNull();
    fireEvent.change(select, { target: { value: 'Status' } });
    const list = await screen.findByRole('list', { name: 'ตาราง Status' });
    expect(within(list).getByRole('button', { name: 'พิษ' })).toBeTruthy();
  });

  it('ISK-181_C2_cards_no_row_buttons', async () => {
    fakeServer({ Ability: [ABILITY, TEST_SKILL] });
    mount();
    const list = await openAbility();
    const card = within(list).getByRole('button', { name: 'The First Light' });
    expect(within(card).getByText('แสง')).toBeTruthy();
    expect(within(card).getByText('F')).toBeTruthy();
    expect(within(list).queryByRole('button', { name: 'ทำสำเนา The First Light' })).toBeNull();
    expect(within(list).queryByRole('button', { name: 'ลบ The First Light' })).toBeNull();
    expect(within(list).queryByText(/Rank/)).toBeNull();
  });

  it('ISK-181_C3_full_screen_form_save_and_back', async () => {
    const server = fakeServer({ Ability: [ABILITY, TEST_SKILL] });
    mount();
    fireEvent.click(within(await openAbility()).getByRole('button', { name: 'The First Light' }));
    expect(screen.getByRole('heading', { name: 'The First Light' })).toBeTruthy();
    for (const b of ['กลับ', 'บันทึก', 'ยกเลิก']) expect(screen.getByRole('button', { name: b })).toBeTruthy();
    expect(screen.queryByRole('list', { name: 'ตาราง Ability' })).toBeNull();
    fireEvent.change(screen.getByLabelText('ชื่อ'), { target: { value: 'แสงแรก' } });
    fireEvent.click(screen.getByRole('button', { name: 'บันทึก' }));
    await waitFor(() => expect(server.puts).toHaveLength(1));
    expect(server.puts[0]!.value[0]!.name).toBe('แสงแรก');
    fireEvent.click(screen.getByRole('button', { name: 'กลับ' }));
    const card = within(await screen.findByRole('list', { name: 'ตาราง Ability' })).getByRole('button', { name: 'แสงแรก' });
    await waitFor(() => expect(document.activeElement).toBe(card));
  });

  it('ISK-181_C4_cancel_drops_edit', async () => {
    const server = fakeServer({ Ability: [ABILITY, TEST_SKILL] });
    mount();
    fireEvent.click(within(await openAbility()).getByRole('button', { name: 'The First Light' }));
    fireEvent.change(screen.getByLabelText('ชื่อ'), { target: { value: 'xx' } });
    fireEvent.click(screen.getByRole('button', { name: 'ยกเลิก' }));
    const list = await screen.findByRole('list', { name: 'ตาราง Ability' });
    expect(within(list).getByRole('button', { name: 'The First Light' })).toBeTruthy();
    expect(within(list).queryByRole('button', { name: 'xx' })).toBeNull();
    expect(server.puts).toHaveLength(0);
  });
});
