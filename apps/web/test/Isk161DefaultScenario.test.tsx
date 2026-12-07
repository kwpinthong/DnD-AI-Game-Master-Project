// ISK-161: the create form reads the default scenario from GET /api/scenario/default (not from the bundle).
import { defaultScenario, type GameView } from '@isekai/protocol';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CreateGameForm } from '../src/CreateGameForm.tsx';
import { mockHttp } from '../src/mock/http.ts';
import { SCENARIOS } from '../src/mock/scenarios.ts';

type Handler = (url: string, init: RequestInit | undefined) => Response | Promise<Response>;

function stubApi(routes: Record<string, Handler>) {
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const method = init?.method ?? 'GET';
    const key = Object.keys(routes).find((k) => {
      const [m, p] = k.split(' ');
      return m === method && url.endsWith(p!);
    });
    if (!key) throw new Error(`unexpected request ${method} ${url}`);
    return routes[key]!(url, init);
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}
const callsTo = (fetchMock: ReturnType<typeof stubApi>, method: string, path: string) =>
  fetchMock.mock.calls.filter(([input, init]) => String(input).endsWith(path) && (init?.method ?? 'GET') === method);

const gm = { id: 'm-gm', gameId: 'g-1', name: 'ต้น' };
const game: GameView = {
  id: 'g-1',
  name: 'ห้องทดสอบ',
  mode: 'online',
  humanGm: true,
  inviteCode: 'K7Q2MX',
  status: 'lobby',
  startedAt: null,
  you: { memberId: gm.id, role: 'gm' },
  members: [{ id: gm.id, name: gm.name, role: 'gm', ready: false, hasCharacter: false }],
  players: { count: 0, min: 2, max: 6 },
  canEditScenario: true,
  startBlockers: [],
};
const created = { token: 'tok-new', expiresAt: '2026-12-22T12:00:00.000Z', member: gm, game };
const CODE = 'ลับเฉพาะ';

function fillAndOpen() {
  render(<CreateGameForm apiBaseUrl="" onCreated={() => {}} onBack={() => {}} />);
  for (const [label, value] of [['Create code', CODE], ['ชื่อเกม', 'ห้องทดสอบ'], ['ชื่อผู้เล่นของคุณ', 'ต้น'], ['PIN ของคุณ', '1234']] as const) {
    const input = screen.getByLabelText(label);
    fireEvent.change(input, { target: { value } });
    fireEvent.blur(input);
  }
  fireEvent.click(screen.getByLabelText(/มี GM คน/));
  fireEvent.click(screen.getByRole('button', { name: 'แก้ scenario' }));
}

describe('ISK-161 default scenario from the API', () => {
  beforeEach(() => sessionStorage.clear());
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    sessionStorage.clear();
  });

  it('ISK-161_C4_create_form_loads_scenario', async () => {
    let answer: (r: Response) => void = () => {};
    let fail = true;
    const fetchMock = stubApi({
      'GET /api/scenario/default': () =>
        fail ? Response.json({ statusCode: 500, error: 'Internal Server Error', message: 'boom' }, { status: 500 }) : new Promise<Response>((resolve) => (answer = resolve)),
      'POST /api/games': () => Response.json(created),
    });
    fillAndOpen();

    // 500: ErrorState; its retry calls exactly once more.
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('เกิดข้อผิดพลาด');
    expect(screen.queryByRole('region', { name: 'แก้ scenario' })).toBeNull();
    expect(callsTo(fetchMock, 'GET', '/api/scenario/default')).toHaveLength(1);
    fail = false;
    fireEvent.click(within(alert).getByRole('button', { name: 'ลองใหม่' }));
    await waitFor(() => expect(callsTo(fetchMock, 'GET', '/api/scenario/default')).toHaveLength(2));

    // Loading: Skeleton until the answer comes.
    expect(screen.getByRole('status')).toBeTruthy();
    expect(screen.queryByRole('region', { name: 'แก้ scenario' })).toBeNull();
    // The mock layer's answer (contract fixture) is what the form gets.
    const mocked = mockHttp(SCENARIOS[0]!, { method: 'GET', path: '/api/scenario/default' }) as { status: number; body: unknown };
    expect(mocked.status).toBe(200);
    answer(Response.json(mocked.body));
    const region = await screen.findByRole('region', { name: 'แก้ scenario' });
    expect(callsTo(fetchMock, 'GET', '/api/scenario/default')).toHaveLength(2);
    const header = new Headers((callsTo(fetchMock, 'GET', '/api/scenario/default')[1]![1] as RequestInit).headers);
    expect(decodeURIComponent(header.get('x-create-code')!)).toBe(CODE);

    // Every starting place, as before (the first event's place list).
    const firstEvent = within(region).getAllByRole('group', { name: /^เหตุการณ์ / })[0]!;
    for (const place of defaultScenario().locations) expect(within(firstEvent).getByLabelText(place.name)).toBeTruthy();

    // Untouched scenario: the create request is the same as before (no `scenario` = the default).
    fireEvent.click(screen.getByRole('button', { name: 'กลับไปฟอร์ม' }));
    fireEvent.click(screen.getByRole('button', { name: 'สร้างเกมและรับโค้ด' }));
    await waitFor(() => expect(callsTo(fetchMock, 'POST', '/api/games')).toHaveLength(1));
    expect(JSON.parse(String((callsTo(fetchMock, 'POST', '/api/games')[0]![1] as RequestInit).body))).toEqual({
      createCode: CODE,
      gameName: 'ห้องทดสอบ',
      mode: 'online',
      humanGm: true,
      npcDialogue: 'normal',
      name: 'ต้น',
      pin: '1234',
    });
    expect(callsTo(fetchMock, 'GET', '/api/scenario/default')).toHaveLength(2);
  });
});
