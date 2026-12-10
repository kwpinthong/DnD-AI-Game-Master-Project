// ISK-099: the owner's player-memory settings (a form in the game data editor) and the เกม tab's per-game view of
// what the AI remembers of each player (ISK-098's GET /api/admin/games/:id/memory).
import type { AdminPlayerMemory } from '@isekai/protocol';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ADMIN_TOKEN_KEY, AdminDashboard } from '../src/AdminDashboard.tsx';
import { Gallery } from '../src/dev/Gallery.tsx';
import { GameDataEditor } from '../src/GameDataEditor.tsx';
import { installMock } from '../src/mock/install.ts';
import { scenarioById } from '../src/mock/scenarios.ts';

type Reply = Response | Promise<Response>;
const WEB = join(dirname(fileURLToPath(import.meta.url)), '..', 'src');

// ---------- the settings form ----------
const summary = { name: 'Player_Memory', file: 'player-memory.json', records: 1, updatedAt: '2026-11-22T12:00:00.000Z', canUndo: false };
const DEFAULTS = { maxChars: 10_000, maxTopics: 6, promptTokens: 2_500 };

function dataServer({ put }: { put?: (value: unknown) => Reply } = {}) {
  const puts: unknown[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? 'GET';
      if (url.endsWith('/api/admin/game-data')) return Response.json({ sets: [summary] });
      if (url.endsWith('/api/admin/game-data-audit')) return Response.json({ entries: [] });
      if (url.endsWith('/api/admin/game-data/Player_Memory')) {
        if (method === 'PUT') {
          const { value } = JSON.parse(String(init?.body)) as { value: unknown };
          puts.push(value);
          return put ? put(value) : Response.json({ set: summary, value });
        }
        return Response.json({ set: summary, value: DEFAULTS });
      }
      return Response.json({ code: 'data_set_not_found', message: 'ไม่พบ' }, { status: 404 });
    }),
  );
  return puts;
}

async function openSettings() {
  render(<GameDataEditor apiBaseUrl="" token="adm-1" onForbidden={() => undefined} />);
  fireEvent.click(await screen.findByRole('button', { name: /^Player_Memory \(/ }));
  await screen.findByLabelText('ตัวอักษรรวมสูงสุด');
}
const field = (label: string) => screen.getByLabelText(label) as HTMLInputElement;
const type = (label: string, value: string) => fireEvent.change(field(label), { target: { value } });
const save = () => fireEvent.click(screen.getByRole('button', { name: 'บันทึก' }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  localStorage.clear();
});

describe('ISK-099 settings form', () => {
  it('ISK-099_C1_defaults', async () => {
    dataServer();
    await openSettings();
    expect(field('ตัวอักษรรวมสูงสุด').value).toBe('10000');
    expect(field('จำนวนหัวข้อสูงสุด').value).toBe('6');
    expect(field('token ที่ส่งให้ AI').value).toBe('2500');
    expect(screen.getByText(/ค่าเริ่ม 10,000/)).toBeTruthy();
    expect(screen.getByText(/ถูกบีบทันทีตอนบันทึก กู้คืนไม่ได้.*ไม่ได้ข้อความคืน.*มีผลตั้งแต่การสรุปวันถัดไป/)).toBeTruthy();
  });

  it('ISK-102_C1_shrink_warning', async () => {
    dataServer();
    await openSettings();
    const p = screen.getByText(/ลดตัวอักษรรวมสูงสุดหรือจำนวนหัวข้อสูงสุด/).textContent ?? '';
    expect(p).toMatch(/บีบทันทีตอนบันทึก/);
    expect(p).toMatch(/undo/);
    expect(p).toMatch(/promptTokens|token ที่ส่งให้ AI/);
  });

  it('ISK-099_C2_out_of_range_not_sent', async () => {
    const puts = dataServer();
    await openSettings();
    type('ตัวอักษรรวมสูงสุด', '1000');
    expect(field('ตัวอักษรรวมสูงสุด').getAttribute('aria-invalid')).toBe('true');
    expect(screen.getAllByRole('alert').map((a) => a.textContent).join()).toContain('2,000-30,000');
    save();
    await new Promise((r) => setTimeout(r, 20));
    expect(puts).toHaveLength(0);
    type('ตัวอักษรรวมสูงสุด', '30000');
    save();
    expect(await screen.findByText('บันทึกแล้ว')).toBeTruthy();
    expect(puts).toEqual([{ ...DEFAULTS, maxChars: 30_000 }]);
  });

  it('ISK-099_C3_save_fails_keeps_edit', async () => {
    dataServer({ put: () => Response.json({ code: 'game_not_found', message: 'บันทึกไม่ได้ ลองใหม่' }, { status: 404 }) });
    await openSettings();
    type('จำนวนหัวข้อสูงสุด', '9');
    save();
    expect((await screen.findByRole('alert')).textContent).toContain('บันทึกไม่ได้ ลองใหม่');
    expect(field('จำนวนหัวข้อสูงสุด').value).toBe('9');
  });

  it.each([
    ['จำนวนหัวข้อสูงสุด', '0'],
    ['จำนวนหัวข้อสูงสุด', '13'],
    ['token ที่ส่งให้ AI', '499'],
    ['token ที่ส่งให้ AI', '8001'],
    ['token ที่ส่งให้ AI', ''],
    ['token ที่ส่งให้ AI', '2.5'],
  ])('ISK-099_C9_invalid_%s_%s', async (label, value) => {
    const puts = dataServer();
    await openSettings();
    type(label, value);
    expect(field(label).getAttribute('aria-invalid')).toBe('true');
    save();
    await new Promise((r) => setTimeout(r, 20));
    expect(puts).toHaveLength(0);
  });

  it('ISK-099_C9_min_is_saved', async () => {
    const puts = dataServer();
    await openSettings();
    type('ตัวอักษรรวมสูงสุด', '2000');
    save();
    expect(await screen.findByText('บันทึกแล้ว')).toBeTruthy();
    expect(puts).toEqual([{ ...DEFAULTS, maxChars: 2_000 }]);
  });

  it('ISK-099_C10_saved_and_saving', async () => {
    let release: (r: Response) => void = () => undefined;
    dataServer({ put: (value) => new Promise<Response>((r) => (release = () => r(Response.json({ set: summary, value })))) });
    await openSettings();
    type('token ที่ส่งให้ AI', '4000');
    save();
    expect(await screen.findByText(/กำลังทำงาน/)).toBeTruthy();
    release(new Response());
    expect(await screen.findByText('บันทึกแล้ว')).toBeTruthy();
    expect(field('token ที่ส่งให้ AI').value).toBe('4000');
  });
});

// ---------- the memory panel ----------
const topic = (over: Partial<AdminPlayerMemory['players'][0]['topics'][0]> = {}) => ({ topicId: 't1', title: 'พ่อค้า', summary: 'คุยกับ {{n:npc-1}}', firstDay: 1, lastDay: 3, ...over });
const MEMORY: AdminPlayerMemory = {
  maxChars: 10_000,
  maxTopics: 6,
  players: [
    { memberId: 'm-1', name: 'ลิน', charCount: 321, topics: [topic(), topic({ topicId: 't2', title: 'ตลาด', summary: 'ซื้อของ', firstDay: 2, lastDay: 2 })] },
    { memberId: 'm-2', name: 'ดาริน', charCount: 0, topics: [] },
  ],
  names: { '{{n:npc-1}}': 'มาร์คัส' },
};
const GAMES = [{ id: 'g-play', name: 'ทดสอบ', phase: 'playing', endedReason: null, day: 4, period: 'EOSORIA', playerCount: 2, lastActionAt: '2026-11-23T08:00:00.000Z', aiUsd: 0.42 }];

function adminServer(memory: () => Reply) {
  let hits = 0;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL) => {
      const path = new URL(String(input)).pathname;
      if (path === '/api/admin/games') return Response.json({ games: GAMES });
      if (path === '/api/admin/games/g-play/memory') {
        hits += 1;
        return memory();
      }
      return Response.json({ code: 'game_not_found', message: 'ไม่พบ' }, { status: 404 });
    }),
  );
  return () => hits;
}

async function openMemory() {
  localStorage.setItem(ADMIN_TOKEN_KEY, JSON.stringify({ token: 'adm-1', expiresAt: '2999-01-01T00:00:00.000Z' }));
  render(<AdminDashboard apiBaseUrl="http://api" />);
  fireEvent.click(screen.getByRole('button', { name: 'เกมทั้งหมด' }));
  fireEvent.click(await screen.findByRole('button', { name: 'ดูความจำผู้เล่น ทดสอบ' }));
}
const panel = () => screen.findByRole('region', { name: 'ความจำผู้เล่น' });

describe('ISK-099 memory panel', () => {
  it('ISK-099_C4_players_topics_counter_expand', async () => {
    adminServer(() => Response.json(MEMORY));
    await openMemory();
    const p = await panel();
    expect(within(p).getByText('ลิน')).toBeTruthy();
    expect(within(p).getByText('ดาริน')).toBeTruthy();
    expect(within(p).getByText('321 / 10,000')).toBeTruthy();
    const title = within(p).getByRole('button', { name: /พ่อค้า/ });
    expect(title.textContent).toContain('วันที่ 1-3');
    expect(within(p).queryByText(/คุยกับ/)).toBeNull();
    fireEvent.click(title);
    expect(within(p).getByText(/คุยกับ/)).toBeTruthy();
  });

  it('ISK-099_C5_empty_and_error_retry', async () => {
    let n = 0;
    adminServer(() => (n++ === 0 ? Response.json({ code: 'game_not_found', message: 'โหลดไม่ได้' }, { status: 404 }) : Response.json({ ...MEMORY, players: [], names: {} })));
    await openMemory();
    const p = await panel();
    expect((await within(p).findByRole('alert')).textContent).toContain('โหลดไม่ได้');
    fireEvent.click(within(p).getByRole('button', { name: 'ลองใหม่' }));
    expect(await within(p).findByText('ยังไม่มีความจำ')).toBeTruthy();
  });

  it('ISK-099_C6_names_and_escape', async () => {
    adminServer(() => Response.json({ ...MEMORY, players: [{ ...MEMORY.players[0]!, topics: [topic({ summary: 'คุยกับ {{n:npc-1}} <script>alert(1)</script>' })] }] }));
    await openMemory();
    const p = await panel();
    fireEvent.click(await within(p).findByRole('button', { name: /พ่อค้า/ }));
    expect(p.textContent).toContain('คุยกับ มาร์คัส <script>alert(1)</script>');
    expect(p.querySelector('script')).toBeNull();
    expect(p.textContent).not.toContain('{{n:npc-1}}');
  });

  it('ISK-099_C7_401_goes_to_code_page', async () => {
    adminServer(() => Response.json({ code: 'unauthorized', message: 'เข้าด้วย admin code ก่อน' }, { status: 401 }));
    await openMemory();
    expect(await screen.findByLabelText('admin code')).toBeTruthy();
    expect(localStorage.getItem(ADMIN_TOKEN_KEY)).toBeNull();
  });

  it('ISK-099_C10_panel_loading', async () => {
    adminServer(() => new Promise<Response>(() => undefined));
    await openMemory();
    const p = await panel();
    expect(within(p).getByRole('status').getAttribute('aria-busy')).toBe('true');
  });

  it('ISK-099_C11_one_has_topics_other_none_unknown_token_server_count', async () => {
    adminServer(() => Response.json({ ...MEMORY, names: {}, players: [{ ...MEMORY.players[0]!, charCount: 999 }, MEMORY.players[1]!] }));
    await openMemory();
    const p = await panel();
    await within(p).findByText('ลิน');
    expect(within(p).getByText('999 / 10,000')).toBeTruthy();
    const dar = within(p).getByRole('group', { name: 'ดาริน' });
    expect(within(dar).getByText('ยังไม่มีความจำ')).toBeTruthy();
    const lin = within(p).getByRole('group', { name: 'ลิน' });
    expect(within(lin).queryByText('ยังไม่มีความจำ')).toBeNull();
    fireEvent.click(within(lin).getAllByRole('button', { name: /พ่อค้า/ })[0]!);
    expect(lin.textContent).toContain('{{n:npc-1}}');
  });
});

// ---------- 390 px + gallery ----------
describe('ISK-099 390 px and the gallery', () => {
  const css = readFileSync(join(WEB, 'library.css'), 'utf8');

  it('ISK-099_C8_css_buttons_44_no_overflow', () => {
    expect(css).toMatch(/\.pmem button[^{]*\{[^}]*min-height:\s*44px[^}]*\}/);
    expect(css).toMatch(/\.pmem button[^{]*\{[^}]*min-width:\s*44px[^}]*\}/);
    expect(css).toMatch(/\.pmem[^{]*\{[^}]*overflow-wrap:\s*anywhere/);
    expect(css).not.toMatch(/\.pmem[^{]*\{[^}]*overflow-x:\s*(?:scroll|auto)/);
  });

  it('ISK-099_C8_C12_gallery_has_every_state', () => {
    const want: [string, string][] = [
      ['memory-settings', 'game-data'],
      ['memory-settings-saving', 'game-data'],
      ['memory-settings-error', 'game-data'],
      ['admin-memory', 'admin-games'],
      ['admin-memory-loading', 'admin-games'],
      ['admin-memory-error', 'admin-games'],
      ['admin-memory-empty', 'admin-games'],
      ['admin-memory-401', 'ai-usage'],
    ];
    for (const [id, screenId] of want) {
      const s = scenarioById(id);
      expect(s.id).toBe(id);
      expect(s.screens).toContain(screenId);
    }
  });

  it('ISK-099_C12_gallery_shows_the_panel_from_the_mock', async () => {
    const uninstall = installMock({ timeScale: 0.01, latencyMs: 0 });
    try {
      render(<Gallery search="?screen=admin-games&scenario=admin-memory" />);
      fireEvent.click((await screen.findAllByRole('button', { name: /^ดูความจำผู้เล่น/ }))[0]!);
      const p = await panel();
      await waitFor(() => expect(within(p).getAllByRole('group').length).toBeGreaterThanOrEqual(2));
    } finally {
      uninstall();
    }
  });
});
