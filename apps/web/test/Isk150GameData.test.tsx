import { SET_LABELS } from '../src/game-data/table-sets.ts';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ADMIN_TOKEN_KEY, AdminDashboard } from '../src/AdminDashboard.tsx';
import { GameDataEditor } from '../src/GameDataEditor.tsx';

// ISK-150: the game-data editor looks like mockup A4/A5 (icon + name + badge list, framed form, where the picture comes from).

type Row = Record<string, unknown>;
const ABILITY: Row = { name: 'The First Light', rank: 'F', alignment: 'Neutral', category: 'แสง', triggerType: 'Active', dailyLimit: 0, effects: [], matchVerbTags: [], matchTargetTags: [], note: '' };
const FX_ABILITY: Row = { ...ABILITY, icon: { kind: 'builtin', name: 'fx-buff' } };
const TEST_SKILL: Row = { ...ABILITY, name: 'สกิลทดสอบ', category: 'ทดสอบ' };
const ITEM: Row = { name: 'ดาบ', rank: 'F', alignment: 'Neutral', category: 'อาวุธ', triggerType: 'Passive', dailyLimit: 0, effects: [], matchVerbTags: [], matchTargetTags: [], note: '', icon: { kind: 'upload', id: 'img-1' } };
const STATUS: Row = { name: 'พิษ', kind: 'debuff', description: 'เสียเลือด', sources: [] };

const summary = (name: string, canUndo = false) => ({ name, file: `${name.toLowerCase()}.json`, records: 1, updatedAt: '2026-11-22T12:00:00.000Z', canUndo });
function fakeServer(sets: Record<string, Row[]>) {
  const puts: { name: string; value: Row[] }[] = [];
  const calls: string[] = [];
  let canUndo = false;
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
        canUndo = true;
      }
      return Response.json({ set: summary(name, canUndo), value: sets[name] });
    }),
  );
  return { puts, calls };
}
const mount = () => render(<GameDataEditor apiBaseUrl="" token="adm-1" onForbidden={() => {}} />);
async function openSet(name: string) {
  fireEvent.click(await screen.findByRole('button', { name: new RegExp(`^(${name}|${SET_LABELS[name] ?? name}) `) }));
  return screen.findByRole('table', { name: `ตาราง ${name}` });
}
const source = () => screen.getByTestId('icon-source').textContent;

describe('game-data editor look (ISK-150)', () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    localStorage.clear();
  });

  it('ISK-150_C1_ability_default_art', async () => {
    fakeServer({ Ability: [ABILITY] });
    mount();
    const table = await openSet('Ability');
    expect(within(table).getByAltText('The First Light').getAttribute('src')).toMatch(/skill-the-first-light\.webp/);
    fireEvent.click(within(table).getByRole('button', { name: 'The First Light' }));
    expect(source()).toBe('รูปตั้งต้น (gen-v1)');
  });

  it('ISK-150_C2_upload_and_fx_by_type', async () => {
    fakeServer({ Ability: [ABILITY, TEST_SKILL], Item: [ITEM] });
    mount();
    let table = await openSet('Item');
    expect(within(table).getByAltText('ดาบ').getAttribute('src')).toBe('/api/images/img-1');
    fireEvent.click(within(table).getByRole('button', { name: 'ดาบ' }));
    expect(source()).toBe('รูปที่อัปโหลด');
    cleanup();
    mount();
    table = await openSet('Ability');
    expect(within(table).getByRole('img', { name: 'สกิลทดสอบ' }).tagName).toBe('SPAN');
    fireEvent.click(within(table).getByRole('button', { name: 'สกิลทดสอบ' }));
    expect(source()).toBe('ไอคอนตามประเภท');
  });

  it('ISK-150_C3_picked_icon_then_clear', async () => {
    const server = fakeServer({ Ability: [FX_ABILITY] });
    mount();
    const table = await openSet('Ability');
    expect(within(table).getByRole('img', { name: 'The First Light' }).tagName).toBe('SPAN');
    fireEvent.click(within(table).getByRole('button', { name: 'The First Light' }));
    expect(source()).toBe('ไอคอนที่เลือก');
    fireEvent.click(screen.getByRole('button', { name: 'ใช้ไอคอนตามประเภท' }));
    fireEvent.click(screen.getByRole('button', { name: 'บันทึก' }));
    await waitFor(() => expect(server.puts).toHaveLength(1));
    expect(server.puts[0]!.value[0]).not.toHaveProperty('icon');
    await waitFor(() => expect(source()).toBe('รูปตั้งต้น (gen-v1)'));
    expect(within(screen.getByRole('table', { name: 'ตาราง Ability' })).getByAltText('The First Light').getAttribute('src')).toMatch(/skill-the-first-light\.webp/);
  });

  it('ISK-150_C4_status_save_payload_and_undo', async () => {
    const server = fakeServer({ Status: [STATUS] });
    mount();
    const table = await openSet('Status');
    fireEvent.click(within(table).getByRole('button', { name: 'พิษ' }));
    fireEvent.change(screen.getByLabelText('ชื่อ'), { target: { value: 'พิษร้าย' } });
    fireEvent.click(screen.getByRole('button', { name: 'บันทึก' }));
    await waitFor(() => expect(server.puts).toHaveLength(1));
    expect(server.puts[0]).toEqual({ name: 'Status', value: [{ ...STATUS, name: 'พิษร้าย' }] });
    fireEvent.click(screen.getByRole('button', { name: 'เครื่องมือเพิ่มเติม' }));
    const undo = await screen.findByRole('button', { name: 'ย้อนการแก้ล่าสุด (undo)' });
    await waitFor(() => expect((undo as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(undo);
    await waitFor(() => expect(server.calls.some((c) => c.startsWith('POST') && c.endsWith('/game-data/Status/undo'))).toBe(true));
  });

  it('ISK-150_C5_phone_row_opens_full_form_back_refocuses', async () => {
    fakeServer({ Ability: [ABILITY, TEST_SKILL] });
    vi.stubGlobal('matchMedia', (q: string) => ({ matches: true, media: q, addEventListener: () => {}, removeEventListener: () => {} }));
    mount();
    fireEvent.change(await screen.findByRole('combobox', { name: 'ชุดข้อมูลเกม' }), { target: { value: 'Ability' } });
    const list = await screen.findByRole('list', { name: 'ตาราง Ability' });
    fireEvent.click(within(list).getByRole('button', { name: 'สกิลทดสอบ' }));
    expect(screen.getByRole('region', { name: /แก้แถว/ })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'กลับ' }));
    expect(screen.queryByRole('region', { name: /แก้แถว/ })).toBeNull();
    const row = within(await screen.findByRole('list', { name: 'ตาราง Ability' })).getByRole('button', { name: 'สกิลทดสอบ' });
    await waitFor(() => expect(document.activeElement).toBe(row));
  });

  it('ISK-150_C6_inside_admin_shell', async () => {
    localStorage.setItem(ADMIN_TOKEN_KEY, JSON.stringify({ token: 'adm-1', expiresAt: '2099-01-01T00:00:00.000Z' }));
    fakeServer({ Status: [STATUS] });
    render(<AdminDashboard apiBaseUrl="" />);
    const nav = await screen.findByRole('navigation', { name: 'ผู้ดูแล' });
    expect(within(nav).getAllByRole('button')).toHaveLength(8);
    fireEvent.click(within(nav).getByRole('button', { name: 'ข้อมูลเกม' }));
    expect(within(nav).getByRole('button', { name: 'ข้อมูลเกม' }).getAttribute('aria-current')).toBe('page');
    expect(await screen.findByRole('button', { name: /^สถานะ / })).toBeTruthy();
  });
});
