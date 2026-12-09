import type { GmConsoleResponse, RoomEntry } from '@isekai/protocol';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { GmConsole } from '../src/GmConsole.tsx';

/** ISK-145: GM console as mockup G1 / M3 (the disclosure forms, the curses, the switch, the story feed). */

function stubApi(routes: Record<string, (init: RequestInit | undefined) => Response>) {
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const method = init?.method ?? 'GET';
    const key = Object.keys(routes).find((k) => {
      const [m, p] = k.split(' ');
      return m === method && url.endsWith(p!);
    });
    if (!key) throw new Error(`unexpected request ${method} ${url}`);
    return routes[key]!(init);
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

const bodyOf = (fetchMock: ReturnType<typeof stubApi>, method: string, path: string) =>
  fetchMock.mock.calls.filter(([input, init]) => String(input).endsWith(path) && (init?.method ?? 'GET') === method).map(([, init]) => JSON.parse(String(init?.body ?? 'null')) as unknown);

const curse = { label: 'หวาดกลัว', source: 'Venom of Despair', value: -3, turnsLeft: 2, icon: { kind: 'builtin' as const, name: 'fx-debuff' as const } };
const character = (memberId: string, name: string, curses: (typeof curse)[]) => ({
  memberId, ref: `p-${memberId}`, playerName: name, name, appearance: 'ผ้าคลุมเทา', personality: '',
  hp: { current: 100, max: 100 }, stamina: { current: 30, max: 30 }, injury: 'ปกติ' as const, socialTitle: 'คนแปลกหน้า', reputationScore: 0,
  karma: 0, conduct: 'เป็นกลาง', locationId: 'market', knowsNamesOf: [], npcBonds: [], playerBonds: [], curses,
});
const view: GmConsoleResponse = {
  view: 'gm',
  at: { day: 1, phase: 'EOSORIA', turn: 1 },
  status: 'collecting',
  characters: [character('m-a', 'ลิน', [curse]), character('m-b', 'ดาริน', [])],
  evidence: [], actions: [], events: [], legendaries: [], pending: null, fallbacks: [],
  npcs: [{ npcId: 'npc-1', name: 'พ่อค้า', curses: [{ ...curse, label: 'หวาดระแวง', source: 'Mark of Paranoia', value: -4, turnsLeft: 1 }] }],
};
const emptyLog = { overrides: [] };
const base = { 'GET /api/game/gm/console': () => Response.json(view), 'GET /api/game/gm/log': () => Response.json(emptyLog), 'GET /api/game/gm/votes': () => Response.json({ players: 0, entries: [] }) };

describe('ISK-145 GM console (mockup G1 / M3)', () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('ISK-145_C1_event_form_disclosure', async () => {
    const fetchMock = stubApi({ ...base, 'POST /api/game/gm/events': () => Response.json({ event: { id: 'gm-1', day: 2, phase: 'EOSORIA', title: 'พายุเข้า', status: 'pending', outcome: null, outcomeSource: null, outcomeSide: null } }) });
    render(<GmConsole apiBaseUrl="http://api" token="tok" refreshKey="1" />);
    const head = await screen.findByRole('button', { name: /แทรกเหตุการณ์/, expanded: false });
    expect(head.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(head);
    expect(screen.getByRole('button', { name: /แทรกเหตุการณ์/, expanded: true })).toBeTruthy();
    const form = screen.getByRole('form', { name: 'แทรกเหตุการณ์' });
    fireEvent.change(within(form).getByLabelText('วันที่'), { target: { value: '2' } });
    fireEvent.change(within(form).getByLabelText('ชื่อเหตุการณ์'), { target: { value: 'พายุเข้า' } });
    fireEvent.change(within(form).getByLabelText('เหตุผล'), { target: { value: 'เพิ่มแรงกดดัน' } });
    fireEvent.click(within(form).getByRole('button', { name: 'แทรกเหตุการณ์' }));
    await waitFor(() => expect(bodyOf(fetchMock, 'POST', '/api/game/gm/events')).toHaveLength(1));
    expect(bodyOf(fetchMock, 'POST', '/api/game/gm/events')[0]).toEqual({ day: 2, phase: 'EOSORIA', title: 'พายุเข้า', description: '', locationId: null, reason: 'เพิ่มแรงกดดัน' });
  });

  it('ISK-145_C2_curses_icon_label_value_turns', async () => {
    stubApi(base);
    render(<GmConsole apiBaseUrl="http://api" token="tok" refreshKey="1" />);
    const people = within(await screen.findByRole('region', { name: 'ตัวละครทั้งหมด' }));
    expect(people.getByText(/หวาดกลัว \(Venom of Despair\) d20 -3 อีก 2 เทิร์น/)).toBeTruthy();
    expect(people.getByRole('img', { name: 'หวาดกลัว' })).toBeTruthy();
    const npcs = within(screen.getByRole('region', { name: 'NPC และค่าความสัมพันธ์' }));
    expect(npcs.getByText(/หวาดระแวง \(Mark of Paranoia\) .*-4 อีก 1 เทิร์น/)).toBeTruthy();
    expect(npcs.getByRole('img', { name: 'หวาดระแวง' })).toBeTruthy();
  });

  it('ISK-145_C3_auto_approve_switch', async () => {
    let on = false;
    const fetchMock = stubApi({
      ...base,
      'GET /api/game/gm/console': () => Response.json({ ...view, autoApproveLines: on }),
      'PUT /api/game/gm/settings': (init) => {
        on = (JSON.parse(String(init?.body)) as { autoApproveLines: boolean }).autoApproveLines;
        return Response.json({ autoApproveLines: on });
      },
    });
    render(<GmConsole apiBaseUrl="http://api" token="tok" refreshKey="1" />);
    const toggle = await screen.findByRole('switch', { name: 'อนุมัติบทพูดอัตโนมัติ' });
    expect(toggle.getAttribute('aria-checked')).toBe('false');
    fireEvent.click(toggle);
    await waitFor(() => expect(bodyOf(fetchMock, 'PUT', '/api/game/gm/settings')).toEqual([{ autoApproveLines: true }]));
    await waitFor(() => expect(screen.getByRole('switch', { name: 'อนุมัติบทพูดอัตโนมัติ' }).getAttribute('aria-checked')).toBe('true'));
  });

  it('ISK-145_C4_story_feed_in_console', async () => {
    stubApi(base);
    const entry = (seq: number, text: string, kind: RoomEntry['kind'] = 'feed'): RoomEntry => ({ seq, kind, day: 1, phase: 'EOSORIA', turn: 1, place: null, text });
    render(<GmConsole apiBaseUrl="http://api" token="tok" refreshKey="1" entries={[entry(1, 'ประตูหินเปิดออกช้าๆ ฝุ่นละอองลอยวน'), entry(2, 'คำกระซิบลับของผู้เล่น', 'whisper')]} />);
    const story = within(await screen.findByRole('region', { name: 'เรื่องที่กำลังเล่น' }));
    expect(story.getByText(/ประตูหินเปิดออกช้าๆ/)).toBeTruthy();
    // only the public story kinds: a whisper never lands in the GM's story panel
    expect(screen.queryByText(/คำกระซิบลับของผู้เล่น/)).toBeNull();
  });
});
