import { SET_LABELS } from '../src/game-data/table-sets.ts';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { GameDataEditor } from '../src/GameDataEditor.tsx';

// ISK-122: Ability / Item / Status as a table + a form over the same PUT of the whole set.

type Row = Record<string, unknown> & { name: string; dailyLimit: number; effects: { value: number; duration: Record<string, unknown> }[] };
const seed = (file: string) => JSON.parse(readFileSync(resolve(__dirname, '../../server/assets', file), 'utf8')) as Row[];
const ABILITY = seed('ability.json');
const ITEMS = seed('item.json').slice(0, 2);
const VENOM_AT = ABILITY.findIndex((r) => r.name === 'Venom of Despair');
const VENOM = ABILITY[VENOM_AT]!;
// C1's "3 rows": Venom of Despair is row 17 of the seed, so the 3 rows are the first two and Venom.
const THREE = [ABILITY[0]!, ABILITY[1]!, VENOM];

const summary = (name: string, records: number, canUndo = false) => ({ name, file: `${name.toLowerCase()}.json`, records, updatedAt: '2026-11-22T12:00:00.000Z', canUndo });
const INVALID = { code: 'invalid_input', message: 'ข้อมูลไม่ตรง schema', fields: { '[3].effects[0].value': 'ต้องเป็นตัวเลขที่ถูกต้อง' } };

type Put = (name: string, value: unknown) => Response | Promise<Response> | undefined;
function fakeServer(initial: Record<string, unknown>, opts: { put?: Put; listFailsOnce?: boolean } = {}) {
  const state = { sets: { ...initial }, prev: {} as Record<string, unknown>, listCalls: 0 };
  const calls: { method: string; url: string; body?: { value: unknown } }[] = [];
  const reply = (name: string) => Response.json({ set: summary(name, (state.sets[name] as unknown[]).length, name in state.prev), value: state.sets[name] });
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? 'GET';
      calls.push({ method, url, ...(init?.body ? { body: JSON.parse(String(init.body)) as { value: unknown } } : {}) });
      if (url.endsWith('/api/admin/game-data')) {
        state.listCalls += 1;
        if (opts.listFailsOnce && state.listCalls === 1) throw new TypeError('network');
        return Response.json({ sets: Object.keys(state.sets).map((n) => summary(n, (state.sets[n] as unknown[]).length, n in state.prev)) });
      }
      if (url.endsWith('/api/admin/game-data-audit')) return Response.json({ entries: [] });
      const undo = /game-data\/(\w+)\/undo$/.exec(url);
      if (undo) {
        state.sets[undo[1]!] = state.prev[undo[1]!];
        delete state.prev[undo[1]!];
        return reply(undo[1]!);
      }
      const one = /game-data\/(\w+)$/.exec(url);
      if (!one) return Response.json({ code: 'data_set_not_found', message: 'ไม่พบ' }, { status: 404 });
      const name = one[1]!;
      if (method === 'PUT') {
        const body = JSON.parse(String(init?.body)) as { value: unknown };
        const custom = await opts.put?.(name, body.value);
        if (custom) return custom;
        state.prev[name] = state.sets[name];
        state.sets[name] = body.value;
      }
      return reply(name);
    }),
  );
  return { calls, puts: () => calls.filter((c) => c.method === 'PUT') };
}

const mount = () => render(<GameDataEditor apiBaseUrl="" token="adm-1" onForbidden={() => {}} />);
async function openSet(name: string) {
  fireEvent.click(await screen.findByRole('button', { name: new RegExp(`^(${name}|${SET_LABELS[name] ?? name}) `) }));
  return screen.findByRole('table', { name: `ตาราง ${name}` });
}
const rowCount = (table: HTMLElement) => within(table).getAllByRole('row').length - 1;
async function openRow(name: string) {
  fireEvent.click(screen.getByRole('button', { name }));
  return screen.findByRole('region', { name: `แก้แถว: ${name}` });
}
const effect1 = (form: HTMLElement) => within(form).getByRole('group', { name: 'Effect 1' });
const limit = (form: HTMLElement) => within(form).getByLabelText(/ใช้ได้ต่อวัน/) as HTMLInputElement;
const typed = (el: HTMLElement, value: string) => fireEvent.change(el, { target: { value } });
const save = () => fireEvent.click(screen.getByRole('button', { name: 'บันทึก' }));
const unload = () => {
  const event = new Event('beforeunload', { cancelable: true });
  window.dispatchEvent(event);
  return event.defaultPrevented;
};

describe('game data table editor (ISK-122)', () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('ISK-122_C1_table_and_search', async () => {
    fakeServer({ Ability: THREE });
    mount();
    const table = await openSet('Ability');
    expect(rowCount(table)).toBe(3);
    const row = within(table).getByRole('button', { name: 'The First Light' }).closest('tr')!;
    expect(row.textContent).toContain('SS');
    expect(row.textContent).toContain('ฝ่ายดี');
    expect(within(row).getByRole('img')).toBeTruthy();
    typed(screen.getByLabelText('ค้นหาชื่อ'), 'venom');
    expect(rowCount(table)).toBe(1);
    expect(within(table).getByRole('button', { name: 'Venom of Despair' })).toBeTruthy();
    typed(screen.getByLabelText('ค้นหาชื่อ'), 'zzz');
    expect(screen.getByText('ไม่พบแถวที่ค้น')).toBeTruthy();
  });

  it('ISK-122_C2_edit_row_and_save', async () => {
    const server = fakeServer({ Ability: ABILITY });
    mount();
    await openSet('Ability');
    const form = await openRow('Venom of Despair');
    typed(limit(form), '3');
    typed(within(effect1(form)).getByLabelText('ค่า'), '-2');
    fireEvent.click(within(form).getByRole('option', { name: 'พิษ' }));
    save();
    expect(await screen.findByText('บันทึกแล้ว')).toBeTruthy();
    const expected = structuredClone(ABILITY);
    expected[VENOM_AT] = { ...VENOM, dailyLimit: 3, effects: [{ ...VENOM.effects[0]!, value: -2 }, ...VENOM.effects.slice(1)], icon: { kind: 'builtin', name: 'fx-poison' } };
    expect(server.puts()).toHaveLength(1);
    expect(server.puts()[0]!.body!.value).toEqual(expected);
  });

  it('ISK-122_C3_duration_count', async () => {
    const server = fakeServer({ Ability: ABILITY });
    mount();
    await openSet('Ability');
    const form = await openRow('Venom of Despair');
    const group = effect1(form);
    expect(within(group).getByLabelText('จำนวน')).toBeTruthy();
    typed(within(group).getByLabelText('ระยะเวลา'), 'instant');
    expect(within(group).queryByLabelText('จำนวน')).toBeNull();
    save();
    await screen.findByText('บันทึกแล้ว');
    expect((server.puts()[0]!.body!.value as Row[])[VENOM_AT]!.effects[0]!.duration).toEqual({ unit: 'instant' });
    typed(within(group).getByLabelText('ระยะเวลา'), 'day');
    expect(within(group).getByLabelText('จำนวน')).toBeTruthy();
    expect(within(group).getByText(/ต้องกรอกจำนวนเต็ม/)).toBeTruthy();
    expect((screen.getByRole('button', { name: 'บันทึก' }) as HTMLButtonElement).disabled).toBe(true);
    typed(within(group).getByLabelText('จำนวน'), '2');
    expect((screen.getByRole('button', { name: 'บันทึก' }) as HTMLButtonElement).disabled).toBe(false);
  });

  it('ISK-122_C4_add_copy_delete', async () => {
    const server = fakeServer({ Ability: ABILITY });
    mount();
    const table = await openSet('Ability');
    fireEvent.click(within(table).getByRole('button', { name: 'Venom of Despair' }));
    fireEvent.click(screen.getByRole('button', { name: 'ทำสำเนา Venom of Despair' }));
    expect(within(table).getByRole('button', { name: 'Venom of Despair (สำเนา)' })).toBeTruthy();
    save();
    await screen.findByText('บันทึกแล้ว');
    const sent = server.puts()[0]!.body!.value as Row[];
    expect(sent).toHaveLength(ABILITY.length + 1);
    expect(sent.find((r) => r.name === 'Venom of Despair (สำเนา)')).toEqual({ ...VENOM, name: 'Venom of Despair (สำเนา)' });

    fireEvent.click(within(table).getByRole('button', { name: 'Venom of Despair' }));
    fireEvent.click(screen.getByRole('button', { name: 'ลบ Venom of Despair' }));
    fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'ยกเลิก' }));
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(within(table).getByRole('button', { name: 'Venom of Despair' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'ลบ Venom of Despair' }));
    fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'ลบ' }));
    expect(within(table).queryByRole('button', { name: 'Venom of Despair' })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'เพิ่มแถว' }));
    const form = await screen.findByRole('region', { name: 'แก้แถว: (แถวใหม่)' });
    expect((within(form).getByLabelText('ชื่อ') as HTMLInputElement).value).toBe('');
  });

  it('ISK-122_C5_server_and_network_errors', async () => {
    let mode: 'invalid' | 'network' = 'invalid';
    fakeServer({ Ability: ABILITY }, {
      put: () => {
        if (mode === 'network') throw new TypeError('network');
        return Response.json(INVALID, { status: 400 });
      },
    });
    mount();
    await openSet('Ability');
    const venom = await openRow('Venom of Despair');
    typed(limit(venom), '3');
    save();
    const fourth = await screen.findByRole('region', { name: 'แก้แถว: Grace of Dawn' });
    expect(within(effect1(fourth)).getByText(/ต้องเป็นตัวเลขที่ถูกต้อง/)).toBeTruthy();
    expect(limit(await openRow('Venom of Despair')).value).toBe('3');

    mode = 'network';
    save();
    expect(await screen.findByText(/ติดต่อ server ไม่ได้/)).toBeTruthy();
    expect(limit(screen.getByRole('region', { name: 'แก้แถว: Venom of Despair' })).value).toBe('3');
  });

  it('ISK-122_C6_unsaved_changes', async () => {
    const server = fakeServer({ Ability: THREE, Item: ITEMS });
    mount();
    await openSet('Ability');
    typed(limit(await openRow('Venom of Despair')), '3');
    expect(unload()).toBe(true);

    fireEvent.click(screen.getByRole('button', { name: /^ไอเทม / }));
    fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'ยกเลิก' }));
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(limit(screen.getByRole('region', { name: 'แก้แถว: Venom of Despair' })).value).toBe('3');

    fireEvent.click(screen.getByRole('button', { name: /^ไอเทม / }));
    fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'ทิ้งที่แก้แล้วไปต่อ' }));
    await screen.findByRole('table', { name: 'ตาราง Item' });
    expect(server.puts()).toHaveLength(0);
    expect(unload()).toBe(false);

    await openSet('Ability');
    typed(limit(await openRow('Venom of Despair')), '3');
    expect(unload()).toBe(true);
    save();
    await screen.findByText('บันทึกแล้ว');
    expect(unload()).toBe(false);
  });

  it('ISK-122_C7_states', async () => {
    // loading
    vi.stubGlobal('fetch', vi.fn(() => new Promise<Response>(() => {})));
    mount();
    expect(screen.getByText(/กำลังโหลด/)).toBeTruthy();
    cleanup();

    // GET fails, then retry
    const failing = fakeServer({ Status: [], Ability: ABILITY }, { listFailsOnce: true });
    mount();
    fireEvent.click(await screen.findByRole('button', { name: 'ลองใหม่' }));
    // empty Status
    fireEvent.click(await screen.findByRole('button', { name: /^สถานะ / }));
    expect(await screen.findByText('ชุดนี้ยังไม่มีแถว')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'เพิ่มแถว' })).toBeTruthy();
    expect(failing.calls.filter((c) => c.url.endsWith('/api/admin/game-data')).length).toBeGreaterThanOrEqual(2);
    cleanup();

    // saving: disabled, one PUT
    let release: (r: Response) => void = () => {};
    const slow = fakeServer({ Ability: ABILITY }, { put: () => new Promise<Response>((r) => (release = r)) });
    mount();
    await openSet('Ability');
    typed(limit(await openRow('Venom of Despair')), '3');
    save();
    await waitFor(() => expect((screen.getByRole('button', { name: 'บันทึก' }) as HTMLButtonElement).disabled).toBe(true));
    save();
    expect(slow.puts()).toHaveLength(1);
    release(Response.json({ set: summary('Ability', ABILITY.length), value: ABILITY }));
    expect(await screen.findByText('บันทึกแล้ว')).toBeTruthy();
  });

  it('ISK-122_C8_json_tab_and_undo', async () => {
    const server = fakeServer({ Ability: THREE });
    mount();
    await openSet('Ability');
    fireEvent.click(screen.getByRole('tab', { name: 'ขั้นสูง (JSON)' }));
    const box = (await screen.findByLabelText('JSON ของ Ability')) as HTMLTextAreaElement;
    const edited = THREE.map((r) => (r.name === 'Venom of Despair' ? { ...r, dailyLimit: 5 } : r));
    typed(box, JSON.stringify(edited));
    save();
    await screen.findByText('บันทึกแล้ว');
    expect(server.puts()[0]!.body!.value).toEqual(edited);
    fireEvent.click(screen.getByRole('button', { name: 'เครื่องมือเพิ่มเติม' }));
    fireEvent.click(screen.getByRole('button', { name: 'ย้อนการแก้ล่าสุด (undo)' }));
    await screen.findByText('ย้อนแล้ว');
    expect(JSON.parse((screen.getByLabelText('JSON ของ Ability') as HTMLTextAreaElement).value)).toEqual(THREE);
  });
});
