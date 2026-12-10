import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { GameDataEditor } from '../src/GameDataEditor.tsx';

// ISK-180: the game-data page looks like mockup A4/A5 (Thai set pills, list left, form right, one save button).

type Row = Record<string, unknown>;
const ABILITY: Row = { name: 'The First Light', rank: 'F', alignment: 'Neutral', category: 'แสง', triggerType: 'Active', dailyLimit: 0, effects: [], matchVerbTags: [], matchTargetTags: [], note: '' };
const STATUS: Row = { name: 'พิษ', kind: 'debuff', description: 'เสียเลือด', sources: [] };

const summary = (name: string, canUndo = false) => ({ name, file: `${name.toLowerCase()}.json`, records: 1, updatedAt: '2026-11-22T12:00:00.000Z', canUndo });
function fakeServer(sets: Record<string, Row[]>) {
  const puts: { name: string; value: Row[] }[] = [];
  const calls: string[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      calls.push(`${init?.method ?? 'GET'} ${url}`);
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
  return { puts, calls };
}
const mount = () => render(<GameDataEditor apiBaseUrl="" token="adm-1" onForbidden={() => {}} />);
async function openSet(pill: string, table: string) {
  fireEvent.click(await screen.findByRole('button', { name: new RegExp(`^${pill} \\d`) }));
  return screen.findByRole('table', { name: `ตาราง ${table}` });
}

describe('game-data page A4/A5 (ISK-180)', () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('ISK-180_C1_thai_pills_with_count', async () => {
    fakeServer({ Ability: [ABILITY], Status: [STATUS], Foo_Bar: [{ name: 'x' }] });
    mount();
    const nav = await screen.findByRole('navigation', { name: 'ชุดข้อมูลเกม' });
    expect(within(nav).getByRole('button', { name: 'ความสามารถ 1' })).toBeTruthy();
    expect(within(nav).getByRole('button', { name: 'สถานะ 1' })).toBeTruthy();
    expect(within(nav).getByRole('button', { name: 'Foo_Bar 1' })).toBeTruthy();
    expect(within(nav).queryByRole('button', { name: /^Ability/ })).toBeNull();
  });

  it('ISK-180_C2_ability_table_thai_heads_no_buttons_in_cells', async () => {
    fakeServer({ Ability: [ABILITY] });
    mount();
    const table = await openSet('ความสามารถ', 'Ability');
    const heads = within(table).getAllByRole('columnheader').map((h) => h.textContent);
    expect(heads).toEqual(expect.arrayContaining(['ชื่อ', 'ประเภท', 'แรงก์']));
    for (const gone of ['Rank', 'Alignment', 'Trigger']) expect(heads).not.toContain(gone);
    const row = within(table).getByRole('button', { name: 'The First Light' }).closest('tr')!;
    for (const text of ['กลาง', 'แสง', 'F']) expect(within(row).getByText(text)).toBeTruthy();
    expect(within(table).queryByRole('button', { name: 'ทำสำเนา The First Light' })).toBeNull();
  });

  it('ISK-180_C3_status_kind_and_sources', async () => {
    fakeServer({ Status: [STATUS] });
    mount();
    const table = await openSet('สถานะ', 'Status');
    const row = within(table).getByRole('button', { name: 'พิษ' }).closest('tr')!;
    expect(within(row).getByText('debuff')).toBeTruthy();
    expect(row.querySelector('[data-label="มาจาก"]')!.textContent).toBe('-');
  });

  it('ISK-180_C4_form_head_actions_and_save', async () => {
    const server = fakeServer({ Ability: [ABILITY] });
    mount();
    const table = await openSet('ความสามารถ', 'Ability');
    fireEvent.click(within(table).getByRole('button', { name: 'The First Light' }));
    const form = screen.getByRole('region', { name: 'แก้แถว: The First Light' });
    expect(within(form).getByRole('heading', { name: 'The First Light' })).toBeTruthy();
    for (const name of ['ทำสำเนา The First Light', 'ลบ The First Light', 'บันทึก', 'ยกเลิก']) expect(within(form).getByRole('button', { name })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'กลับ' })).toBeNull();
    fireEvent.change(within(form).getByLabelText('ชื่อ'), { target: { value: 'แสงแรก' } });
    fireEvent.click(within(form).getByRole('button', { name: 'บันทึก' }));
    await waitFor(() => expect(server.puts).toHaveLength(1));
    expect(server.puts[0]!.name).toBe('Ability');
    expect(server.puts[0]!.value[0]!.name).toBe('แสงแรก');
  });

  it('ISK-180_C5_cancel_restores_and_drops_added', async () => {
    const server = fakeServer({ Ability: [ABILITY] });
    mount();
    const table = await openSet('ความสามารถ', 'Ability');
    fireEvent.click(within(table).getByRole('button', { name: 'The First Light' }));
    fireEvent.change(screen.getByLabelText('ชื่อ'), { target: { value: 'xx' } });
    fireEvent.click(screen.getByRole('button', { name: 'ยกเลิก' }));
    expect(screen.queryByRole('region', { name: /แก้แถว/ })).toBeNull();
    const after = screen.getByRole('table', { name: 'ตาราง Ability' });
    expect(within(after).getByRole('button', { name: 'The First Light' })).toBeTruthy();
    expect(within(after).queryByRole('button', { name: 'xx' })).toBeNull();
    expect(server.puts).toHaveLength(0);
    fireEvent.click(screen.getByRole('button', { name: 'เพิ่มแถว' }));
    expect(screen.getByRole('region', { name: /แก้แถว/ })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'ยกเลิก' }));
    expect(within(screen.getByRole('table', { name: 'ตาราง Ability' })).getAllByRole('row')).toHaveLength(2);
  });

  it('ISK-180_C6_one_save_copy_delete', async () => {
    const server = fakeServer({ Ability: [ABILITY] });
    mount();
    const table = await openSet('ความสามารถ', 'Ability');
    expect(screen.getByText('เลือกแถวทางซ้ายเพื่อแก้')).toBeTruthy();
    expect(screen.getAllByRole('button', { name: 'บันทึก' })).toHaveLength(1);
    fireEvent.click(within(table).getByRole('button', { name: 'The First Light' }));
    fireEvent.click(screen.getByRole('button', { name: 'ทำสำเนา The First Light' }));
    expect(screen.queryByRole('region', { name: /แก้แถว/ })).toBeNull();
    const copied = screen.getByRole('table', { name: 'ตาราง Ability' });
    expect(within(copied).getByRole('button', { name: 'The First Light (สำเนา)' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'บันทึก' }));
    await waitFor(() => expect(server.puts).toHaveLength(1));
    expect(server.puts[0]!.value).toHaveLength(2);
    fireEvent.click(within(screen.getByRole('table', { name: 'ตาราง Ability' })).getByRole('button', { name: 'The First Light (สำเนา)' }));
    fireEvent.click(screen.getByRole('button', { name: 'ลบ The First Light (สำเนา)' }));
    fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'ลบ' }));
    await waitFor(() => expect(within(screen.getByRole('table', { name: 'ตาราง Ability' })).queryByRole('button', { name: 'The First Light (สำเนา)' })).toBeNull());
  });

  it('ISK-180_C7_more_tools_collapsed', async () => {
    const server = fakeServer({ Ability: [ABILITY] });
    mount();
    await openSet('ความสามารถ', 'Ability');
    const toggle = screen.getByRole('button', { name: 'เครื่องมือเพิ่มเติม' });
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByRole('button', { name: 'export JSON (backup)' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'ย้อนการแก้ล่าสุด (undo)' })).toBeNull();
    expect(screen.queryByRole('region', { name: 'ประวัติการแก้' })).toBeNull();
    fireEvent.click(toggle);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByRole('button', { name: 'ย้อนการแก้ล่าสุด (undo)' })).toBeTruthy();
    expect(screen.getByRole('region', { name: 'ประวัติการแก้' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'export JSON (backup)' }));
    await waitFor(() => expect(server.calls.some((c) => c.endsWith('/api/admin/game-data-export'))).toBe(true));
  });
});
