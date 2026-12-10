import { SET_LABELS, TABLE_SETS } from '../src/game-data/table-sets.ts';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { GameDataEditor } from '../src/GameDataEditor.tsx';

// ISK-190: the personality library ("คลังบุคลิก") is edited as table + form, like Appearance_Options.

type Row = Record<string, unknown>;
const ASSETS = resolve(__dirname, '../../server/assets');
const SEED = JSON.parse(readFileSync(resolve(ASSETS, 'personality-options.json'), 'utf8')) as Row[];
const NAME = 'Personality_Options';

const summary = (name: string, records: number) => ({ name, file: `${name.toLowerCase()}.json`, records, updatedAt: '2026-12-10T12:00:00.000Z', canUndo: false });
function fakeServer(refuseFirst?: Response) {
  let set: Row[] = structuredClone(SEED);
  const puts: { name: string; value: Row[] }[] = [];
  let refused = false;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith('/api/admin/game-data')) return Response.json({ sets: [summary(NAME, set.length)] });
      if (url.endsWith('/api/admin/game-data-audit')) return Response.json({ entries: [] });
      const name = /game-data\/(\w+)$/.exec(url)?.[1] ?? '';
      if (init?.method === 'PUT') {
        const value = (JSON.parse(String(init.body)) as { value: Row[] }).value;
        if (refuseFirst && !refused) {
          refused = true;
          puts.push({ name, value });
          return refuseFirst;
        }
        puts.push({ name, value });
        set = value;
      }
      return Response.json({ set: summary(name, set.length), value: set });
    }),
  );
  return { puts };
}

const mount = () => render(<GameDataEditor apiBaseUrl="" token="adm-1" onForbidden={() => {}} />);
async function openSet() {
  fireEvent.click(await screen.findByRole('button', { name: new RegExp(`^${SET_LABELS[NAME]} 48`) }));
  return screen.findByRole('table', { name: `ตาราง ${NAME}` });
}
const save = () => fireEvent.click(screen.getByRole('button', { name: 'บันทึก' }));
const typed = (el: HTMLElement, value: string) => fireEvent.change(el, { target: { value } });

describe('คลังบุคลิก in the game-data editor (ISK-190)', () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('ISK-190_C1_table_48_rows', async () => {
    fakeServer();
    mount();
    expect(SEED).toHaveLength(48);
    const table = await openSet();
    expect(within(table).getAllByRole('row').length - 1).toBe(48);
    expect(within(table).getAllByRole('columnheader').map((h) => h.textContent)).toEqual(['ข้อความ', 'หมวด', 'รหัส']);
  });

  it('ISK-190_C2_add_row_single_put', async () => {
    const server = fakeServer();
    mount();
    await openSet();
    fireEvent.click(screen.getByRole('button', { name: 'เพิ่มแถว' }));
    const form = await screen.findByRole('region', { name: 'แก้แถว: (แถวใหม่)' });
    typed(within(form).getByLabelText(/^หมวด/), 'fear');
    typed(within(form).getByLabelText(/^id/), 'fear-dark-water');
    typed(within(form).getByLabelText(/^ข้อความ/), 'กลัวน้ำลึกที่มองไม่เห็นก้น');
    save();
    await waitFor(() => expect(server.puts).toHaveLength(1));
    expect(server.puts[0]!.name).toBe(NAME);
    expect(server.puts[0]!.value).toHaveLength(49);
    expect(server.puts[0]!.value[48]).toEqual({ category: 'fear', id: 'fear-dark-water', text: 'กลัวน้ำลึกที่มองไม่เห็นก้น' });
  });

  it('ISK-190_C3_hide_first_row', async () => {
    const server = fakeServer();
    mount();
    const table = await openSet();
    fireEvent.click(within(table).getByRole('button', { name: String(SEED[0]!.text) }));
    const form = await screen.findByRole('region', { name: /^แก้แถว:/ });
    fireEvent.click(within(form).getByLabelText('ซ่อน (ไม่ให้สุ่ม)'));
    save();
    await waitFor(() => expect(server.puts).toHaveLength(1));
    expect(server.puts[0]!.value[0]).toEqual({ ...SEED[0], hidden: true });
    expect(server.puts[0]!.value.slice(1)).toEqual(SEED.slice(1));
  });

  it('ISK-190_C4_server_error_keeps_edit', async () => {
    const msg = 'id trait-kind ซ้ำในหมวด trait';
    const server = fakeServer(Response.json({ code: 'invalid_input', message: 'invalid', fields: { '[3].id': msg } }, { status: 400 }));
    mount();
    const table = await openSet();
    fireEvent.click(within(table).getByRole('button', { name: String(SEED[3]!.text) }));
    const form = await screen.findByRole('region', { name: /^แก้แถว:/ });
    typed(within(form).getByLabelText(/^ข้อความ/), 'ทดสอบแก้');
    save();
    await waitFor(() => expect(server.puts).toHaveLength(1));
    expect((await screen.findAllByText(new RegExp(msg))).length).toBeGreaterThan(0);
    expect((within(screen.getByRole('region', { name: /^แก้แถว:/ })).getByLabelText(/^ข้อความ/) as HTMLTextAreaElement).value).toBe('ทดสอบแก้');
    save();
    await waitFor(() => expect(server.puts).toHaveLength(2));
    expect(server.puts[1]!.value[3]!.text).toBe('ทดสอบแก้');
  });

  it('ISK-194_C1_copy', () => {
    const before = structuredClone(SEED[0]!);
    const c = TABLE_SETS.Personality_Options!.copy!(SEED[0]!);
    expect(c.id).toBe('kind-wary-copy');
    expect(c.text).toBe(`${String(before.text)} (สำเนา)`);
    expect(c.category).toBe(before.category);
    expect(SEED[0]).toEqual(before);
    expect(SEED[0]!.id).toBe('kind-wary');
  });
});
