import { SET_LABELS } from '../src/game-data/table-sets.ts';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { GameDataEditor } from '../src/GameDataEditor.tsx';

// ISK-123: every list data set is a table + form over the same PUT of the whole set (seed = the real assets).

type Row = Record<string, unknown>;
const ASSETS = resolve(__dirname, '../../server/assets');
const seed = (file: string) => JSON.parse(readFileSync(resolve(ASSETS, file), 'utf8')) as unknown;
const LIST_SETS: Record<string, string> = {
  Ability: 'ability.json',
  Item: 'item.json',
  Status: 'status.json',
  NPC: 'npc.json',
  Location: 'location.json',
  Start_Scenarios: 'start-scenarios.json',
  System_Rules: 'system-rules.json',
  World_Timeline: 'world-timeline.json',
  NPC_Schedule: 'npc-schedule.json',
  Day10_Strategies: 'day10-strategies.json',
  Server_Lines: 'server-lines.json',
  Appearance_Options: 'appearance-options.json',
  Personality_Options: 'personality-options.json',
};
const SEEDS: Record<string, unknown> = Object.fromEntries(['Voice', 'Player_Memory'].map((n) => [n, seed(n === 'Voice' ? 'voice.json' : 'player-memory.json')]).concat(Object.entries(LIST_SETS).map(([n, f]) => [n, seed(f)])));
const rowsOf = (name: string) => SEEDS[name] as Row[];

const summary = (name: string, records: number) => ({ name, file: `${name.toLowerCase()}.json`, records, updatedAt: '2026-11-22T12:00:00.000Z', canUndo: false });
function fakeServer(refuse?: (name: string, value: Row[]) => Response | undefined) {
  const sets = structuredClone(SEEDS);
  const puts: { name: string; value: unknown }[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith('/api/admin/game-data')) return Response.json({ sets: Object.keys(sets).map((n) => summary(n, Array.isArray(sets[n]) ? (sets[n] as unknown[]).length : 1)) });
      if (url.endsWith('/api/admin/game-data-audit')) return Response.json({ entries: [] });
      const name = /game-data\/(\w+)$/.exec(url)?.[1] ?? '';
      if (init?.method === 'PUT') {
        const value = (JSON.parse(String(init.body)) as { value: Row[] }).value;
        const refused = refuse?.(name, value);
        if (refused) return refused;
        puts.push({ name, value });
        sets[name] = value;
      }
      return Response.json({ set: summary(name, 1), value: sets[name] });
    }),
  );
  return { puts };
}

const mount = () => render(<GameDataEditor apiBaseUrl="" token="adm-1" onForbidden={() => {}} />);
async function openSet(name: string) {
  fireEvent.click(await screen.findByRole('button', { name: new RegExp(`^(${name}|${SET_LABELS[name] ?? name}) `) }));
  return screen.findByRole('table', { name: `ตาราง ${name}` });
}
const save = () => fireEvent.click(screen.getByRole('button', { name: 'บันทึก' }));
const typed = (el: HTMLElement, value: string) => fireEvent.change(el, { target: { value } });

describe('every list data set as table + form (ISK-123)', () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('ISK-123_C1_round_trip', async () => {
    // the 12 list sets above are all the array files of the assets dir
    expect(readdirSync(ASSETS).filter((f) => f.endsWith('.json') && Array.isArray(seed(f))).sort()).toEqual(Object.values(LIST_SETS).sort());
    const server = fakeServer();
    mount();
    for (const [i, name] of Object.keys(LIST_SETS).entries()) {
      await openSet(name);
      save();
      await waitFor(() => expect(server.puts).toHaveLength(i + 1));
      expect(server.puts[i]!.name).toBe(name);
      expect(server.puts[i]!.value, name).toEqual(rowsOf(name));
    }
  });

  it('ISK-123_C2_every_set_has_table_search_add_copy_delete', async () => {
    fakeServer();
    mount();
    for (const name of Object.keys(LIST_SETS)) {
      const table = await openSet(name);
      expect(screen.getByLabelText('ค้นหาชื่อ'), name).toBeTruthy();
      expect(screen.getByRole('button', { name: 'เพิ่มแถว' }), name).toBeTruthy();
      const first = within(table).getAllByRole('row')[1]!;
      expect(within(first).queryByRole('button', { name: /^(ทำสำเนา|ลบ) / }), name).toBeNull();
      fireEvent.click(within(first).getAllByRole('button')[0]!);
      const form = screen.getByRole('region', { name: /^แก้แถว/ });
      const head = form.querySelector<HTMLElement>('.gdata-table__head')!;
      expect(within(head).getByRole('button', { name: /^ทำสำเนา / }), name).toBeTruthy();
      expect(within(head).getByRole('button', { name: /^ลบ / }), name).toBeTruthy();
      fireEvent.click(within(form).getByRole('button', { name: 'ยกเลิก' }));
      expect(screen.queryByLabelText(new RegExp(`^JSON ของ ${name}$`)), name).toBeNull();
    }
  });

  it('ISK-123_C3_location_nullable_safety', async () => {
    const LOCATION = rowsOf('Location');
    const server = fakeServer();
    mount();
    const table = await openSet('Location');
    fireEvent.click(within(table).getByRole('button', { name: String(LOCATION[0]!.name) }));
    const form = await screen.findByRole('region', { name: `แก้แถว: ${String(LOCATION[0]!.name)}` });
    const safety = within(form).getByLabelText(/Safety/) as HTMLSelectElement;
    expect([...safety.options].map((o) => o.textContent)).toEqual(['ไม่ระบุ', 'SAFE', 'NORMAL', 'DANGER', 'RESTRICTED']);
    typed(safety, 'DANGER');
    save();
    await waitFor(() => expect(server.puts).toHaveLength(1));
    expect(server.puts[0]!.value).toEqual(LOCATION.map((r, i) => (i === 0 ? { ...r, safety: 'DANGER' } : r)));

    typed(within(await screen.findByRole('region', { name: /^แก้แถว:/ })).getByLabelText(/Safety/), '');
    save();
    await waitFor(() => expect(server.puts).toHaveLength(2));
    expect(server.puts[1]!.value).toEqual(LOCATION.map((r, i) => (i === 0 ? { ...r, safety: null } : r)));
  });

  it('ISK-123_C4_world_timeline_new_row_error_by_field', async () => {
    const rows = rowsOf('World_Timeline');
    fakeServer((_name, value) => {
      const empty = value.findIndex((r) => r.name === '');
      return empty < 0 ? undefined : Response.json({ code: 'invalid_input', message: 'ข้อมูลไม่ตรง schema', fields: { [`[${empty}].name`]: 'ต้องไม่ว่าง' } }, { status: 400 });
    });
    mount();
    await openSet('World_Timeline');
    fireEvent.click(screen.getByRole('button', { name: 'เพิ่มแถว' }));
    const form = await screen.findByRole('region', { name: 'แก้แถว: (แถวใหม่)' });
    save();
    const name = within(form).getByLabelText(/^ชื่อ/);
    await waitFor(() => expect(name.getAttribute('aria-invalid')).toBe('true'));
    expect(within(form).getByText(/ต้องไม่ว่าง/)).toBeTruthy();
    expect(rows.length).toBeGreaterThan(0);
  });

  it('ISK-123_C5_npc_schedule_search_and_copy', async () => {
    const SCHEDULE = rowsOf('NPC_Schedule');
    const who = String(SCHEDULE[SCHEDULE.length - 1]!.npc);
    const server = fakeServer();
    mount();
    const table = await openSet('NPC_Schedule');
    typed(screen.getByLabelText('ค้นหาชื่อ'), who);
    expect(within(table).getAllByRole('row').length - 1).toBe(SCHEDULE.filter((r) => String(r.npc).includes(who)).length);
    typed(screen.getByLabelText('ค้นหาชื่อ'), '');

    const first = SCHEDULE[0]!;
    fireEvent.click(within(table).getByRole('button', { name: `${String(first.npc)} @ ${String(first.location)}` }));
    fireEvent.click(screen.getByRole('button', { name: `ทำสำเนา ${String(first.npc)} @ ${String(first.location)}` }));
    save();
    await waitFor(() => expect(server.puts).toHaveLength(1));
    expect(server.puts[0]!.value).toEqual([first, structuredClone(first), ...SCHEDULE.slice(1)]);
  });

  it('ISK-123_C6_voice_and_memory_keep_their_forms', async () => {
    fakeServer();
    mount();
    for (const name of ['Voice', 'Player_Memory']) {
      fireEvent.click(await screen.findByRole('button', { name: new RegExp(`^(${name}|${SET_LABELS[name] ?? name}) `) }));
      await screen.findByRole('region', { name: `แก้ ${name}` });
      await screen.findByText('แก้เป็น JSON ดิบ');
      expect(screen.queryByRole('table', { name: `ตาราง ${name}` })).toBeNull();
    }
  });
});
