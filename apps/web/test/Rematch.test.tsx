// ISK-024: [เล่นรอบใหม่] on the end page (finished and closed early), รอบที่ N + the link to the round before,
// [ไปรอบล่าสุด] on an old round, the new round's token kept beside the old one. Mock http + a fake socket.
import { GameLogResponse, type GameView, type RoomServerMessage } from '@isekai/protocol';
import { CONTRACT_FIXTURES } from '@isekai/protocol/contract';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../src/App.tsx';
import { Gallery } from '../src/dev/Gallery.tsx';
import { GameLog } from '../src/GameHistory.tsx';
import { installMock } from '../src/mock/install.ts';
import { scenarioById } from '../src/mock/scenarios.ts';
import { loadKnownSessions } from '../src/session.ts';

class FakeSocket {
  static readonly OPEN = 1;
  static readonly CLOSED = 3;
  static all: FakeSocket[] = [];
  readyState = 0;
  onopen: (() => void) | null = null;
  onmessage: ((event: { data: string }) => void) | null = null;
  onclose: ((event: { code: number }) => void) | null = null;
  readonly url: string;
  constructor(url: string) {
    this.url = url;
    FakeSocket.all.push(this);
  }
  send() {}
  close() {
    this.readyState = FakeSocket.CLOSED;
  }
  open() {
    this.readyState = FakeSocket.OPEN;
    act(() => this.onopen?.());
  }
  receive(message: RoomServerMessage) {
    act(() => this.onmessage?.({ data: JSON.stringify(message) }));
  }
}

const ME = 'm-nok';
const ENDED_LOG = GameLogResponse.parse(CONTRACT_FIXTURES.GameLogResponse[1]);
const CLOSED_LOG = GameLogResponse.parse(CONTRACT_FIXTURES.GameLogResponse[2]);

const members = (ready: string[] = []): GameView['members'] =>
  [
    { id: ME, name: 'นก' },
    { id: 'm-bell', name: 'เบล' },
    { id: 'm-ton', name: 'ต้น' },
  ].map((m) => ({ ...m, role: 'player' as const, ready: true, hasCharacter: true, rematchReady: ready.includes(m.id) }));

function view(patch: Partial<GameView> = {}, ready: string[] = []): GameView {
  return {
    id: ENDED_LOG.game.id,
    name: 'เมืองก่อนอุกกาบาต',
    mode: 'online',
    humanGm: false,
    inviteCode: 'K7Q2MX',
    status: 'started',
    startedAt: '2026-11-22T12:00:00.000Z',
    you: { memberId: ME, role: 'player' },
    members: members(ready),
    players: { count: 3, min: 2, max: 6 },
    canEditScenario: false,
    startBlockers: [],
    round: { roundNo: 1, previousGameId: null, latestGameId: null },
    ...patch,
  };
}

const NEW_ROUND = view({ id: 'g-2', status: 'lobby', startedAt: null, members: members().map((m) => ({ ...m, ready: false, hasCharacter: false })), round: { roundNo: 2, previousGameId: 'g-1', latestGameId: null } });
const SESSION = { token: 'tok-new', expiresAt: '2026-12-30T00:00:00.000Z', created: false, member: { id: 'm-nok2', gameId: 'g-2', name: 'นก' } };

interface Server {
  calls: string[];
  bodies: unknown[];
  /** GET /api/game by token. */
  games: Record<string, GameView>;
  ready: (body: { ready: boolean }) => Response;
  session: () => Response;
}

/** One server: every call is kept as `METHOD path`; `ready` / `session` answer the two rematch calls. */
function server(patch: Partial<Server> = {}): Server {
  const s: Server = {
    calls: [],
    bodies: [],
    games: { 'tok-old': view() },
    ready: (b) => Response.json(view({}, b.ready ? [ME] : [])),
    session: () => Response.json(SESSION),
    ...patch,
  };
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const path = new URL(url, 'http://x').pathname;
      const method = init?.method ?? 'GET';
      const token = (new Headers(init?.headers).get('authorization') ?? '').replace('Bearer ', '');
      if (url.endsWith('/health')) return Response.json({ ok: true, db: 'connected' });
      s.calls.push(`${method} ${path}`);
      const body: unknown = typeof init?.body === 'string' ? JSON.parse(init.body) : undefined;
      if (body !== undefined) s.bodies.push(body);
      if (path === '/api/game' && method === 'GET') return s.games[token] ? Response.json(s.games[token]) : Response.json({ code: 'session_expired', message: 'หมดอายุ' }, { status: 401 });
      if (path === '/api/game/log') return Response.json(token === 'tok-closed' ? CLOSED_LOG : ENDED_LOG);
      if (path === '/api/game/rematch-ready') return s.ready(body as { ready: boolean });
      if (path === '/api/game/rematch/session') return s.session();
      if (path === '/api/game/character' || path === '/api/game/rating') return Response.json({ code: 'not_found', message: 'ไม่พบ' }, { status: 404 });
      return Response.json({ code: 'not_found', message: 'ไม่พบ' }, { status: 404 });
    }),
  );
  return s;
}

const count = (s: Server, call: string) => s.calls.filter((c) => c === call).length;
const READY = 'POST /api/game/rematch-ready';
const SESSION_CALL = 'POST /api/game/rematch/session';

function page(token = 'tok-old', log: GameLogResponse = ENDED_LOG, onEnterRound = vi.fn()) {
  render(<GameLog log={log} apiBaseUrl="http://api" token={token} onBack={() => {}} onEnterRound={onEnterRound} />);
  return onEnterRound;
}
const panel = async () => within(await screen.findByRole('region', { name: 'เล่นรอบใหม่' }));
const socket = () => waitFor(() => FakeSocket.all.at(-1)!);
const readyLine = (text: string) => screen.findByText(text);
const playButton = () => screen.findByRole('button', { name: 'เล่นรอบใหม่' });

beforeEach(() => {
  FakeSocket.all = [];
  vi.stubGlobal('WebSocket', FakeSocket);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  localStorage.clear();
});

describe('ISK-024', () => {
  it('ISK024_C1_ready_count', async () => {
    server();
    page();
    const button = await playButton();
    expect(button.getAttribute('aria-pressed')).toBe('false');
    await readyLine('พร้อมเล่นรอบใหม่ 0/3');
    fireEvent.click(button);
    await readyLine('พร้อมเล่นรอบใหม่ 1/3');
    expect(screen.getByRole('button', { name: 'ยกเลิก' }).getAttribute('aria-pressed')).toBe('true');
    const s = await socket();
    s.open();
    s.receive({ type: 'rematch_ready', memberId: 'm-bell', ready: true });
    await readyLine('พร้อมเล่นรอบใหม่ 2/3');
    const list = screen.getByRole('list', { name: 'พร้อมเล่นรอบใหม่' });
    expect(within(list).getByText(/เบล/).textContent).toContain('พร้อม');
    expect(within(list).getByText(/ต้น/).textContent).toContain('ยังไม่พร้อม');
  });

  it('ISK024_C2_send_once', async () => {
    const sv = server();
    page();
    const button = await playButton();
    fireEvent.click(button);
    fireEvent.click(button);
    await readyLine('พร้อมเล่นรอบใหม่ 1/3');
    expect(count(sv, READY)).toBe(1);
  });

  it('ISK024_C3_started_takes_new_session_ISK105_C2_waits_character_region', async () => {
    const sv = server({ games: { 'tok-old': view(), 'tok-new': NEW_ROUND } });
    localStorage.setItem('isekai.knownSessions', JSON.stringify([{ token: 'tok-old', gameId: ENDED_LOG.game.id }]));
    render(<App apiBaseUrl="" />);
    fireEvent.click(await screen.findByRole('button', { name: 'เกมของฉัน' }));
    fireEvent.click(await within(await screen.findByRole('region', { name: 'รายการเกม' })).findByRole('button', { name: /^ดูสรุป/ }));
    await playButton();
    const s = await socket();
    s.open();
    s.receive({ type: 'rematch_started', gameId: 'g-2' });
    expect(await screen.findByRole('region', { name: 'สร้างตัวละคร' })).toBeTruthy();
    expect(count(sv, SESSION_CALL)).toBe(1);
    expect(loadKnownSessions()!.map((r) => r.token)).toEqual(expect.arrayContaining(['tok-new', 'tok-old']));
    expect(loadKnownSessions()!.find((r) => r.token === 'tok-new')?.gameId).toBe('g-2');
  });

  it('ISK103_C2_latest_started_goes_to_play', async () => {
    const r2 = view({ id: 'g-2', round: { roundNo: 2, previousGameId: ENDED_LOG.game.id, latestGameId: null } });
    const sv = server({ games: { 'tok-old': view({ round: { roundNo: 1, previousGameId: null, latestGameId: 'g-2' } }), 'tok-new': r2 } });
    localStorage.setItem('isekai.knownSessions', JSON.stringify([{ token: 'tok-old', gameId: ENDED_LOG.game.id }]));
    render(<App apiBaseUrl="" />);
    fireEvent.click(await screen.findByRole('button', { name: 'เกมของฉัน' }));
    fireEvent.click(await within(await screen.findByRole('region', { name: 'รายการเกม' })).findByRole('button', { name: /^ดูสรุป/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'ไปรอบล่าสุด' }));
    await screen.findByRole('region', { name: 'ห้องเล่น' });
    expect(count(sv, SESSION_CALL)).toBe(1);
    expect(loadKnownSessions()!.map((r) => r.token)).toEqual(expect.arrayContaining(['tok-new', 'tok-old']));
  });

  it('ISK103_C3_rematch_started_opens_character_screen', async () => {
    server({ games: { 'tok-old': view(), 'tok-new': NEW_ROUND } });
    localStorage.setItem('isekai.knownSessions', JSON.stringify([{ token: 'tok-old', gameId: ENDED_LOG.game.id }]));
    render(<App apiBaseUrl="" />);
    fireEvent.click(await screen.findByRole('button', { name: 'เกมของฉัน' }));
    fireEvent.click(await within(await screen.findByRole('region', { name: 'รายการเกม' })).findByRole('button', { name: /^ดูสรุป/ }));
    await playButton();
    const s = await socket();
    s.open();
    s.receive({ type: 'rematch_started', gameId: 'g-2' });
    expect(await screen.findByRole('region', { name: 'สร้างตัวละคร' })).toBeTruthy();
    expect(loadKnownSessions()!.find((r) => r.token === 'tok-new')?.gameId).toBe('g-2');
  });

  it('ISK024_C4_session_failed_retry', async () => {
    let fail = true;
    const sv = server({ session: () => (fail ? Response.json({ code: 'member_not_found', message: 'ขอ token ไม่สำเร็จ' }, { status: 404 }) : Response.json(SESSION)) });
    const enter = page();
    await playButton();
    const s = await socket();
    s.open();
    s.receive({ type: 'rematch_started', gameId: 'g-2' });
    const alert = await (await panel()).findByRole('alert');
    expect(alert.textContent).toContain('เข้ารอบใหม่ไม่สำเร็จ');
    fail = false;
    fireEvent.click(within(alert).getByRole('button', { name: 'ลองอีกครั้ง' }));
    await waitFor(() => expect(enter).toHaveBeenCalledTimes(1));
    expect(count(sv, SESSION_CALL)).toBe(2);
  });

  it('ISK024_C5_ai_not_ready', async () => {
    server({ ready: () => Response.json({ code: 'ai_not_ready', message: 'ยังไม่ได้ตั้ง API key' }, { status: 503 }) });
    page();
    fireEvent.click(await playButton());
    const alert = await (await panel()).findByRole('alert');
    expect(alert.textContent).toContain('AI GM ยังไม่พร้อม');
    expect(alert.textContent).toContain('ยังไม่ได้ตั้ง API key');
    expect((screen.getByRole('button', { name: /เล่นรอบใหม่|ยกเลิก/ }) as HTMLButtonElement).disabled).toBe(false);
  });

  it('ISK024_C6_round_number_and_old_round', async () => {
    const r2 = view({ round: { roundNo: 2, previousGameId: 'g-1', latestGameId: null } });
    server({ games: { 'tok-r2': r2, 'tok-r1': view({ id: 'g-1', round: { roundNo: 1, previousGameId: null, latestGameId: 'g-2' } }) } });
    localStorage.setItem('isekai.knownSessions', JSON.stringify([{ token: 'tok-r2', gameId: 'g-2' }, { token: 'tok-r1', gameId: 'g-1' }]));
    page('tok-r2');
    await screen.findByText('รอบที่ 2');
    fireEvent.click(screen.getByRole('button', { name: 'ดูรอบที่ 1' }));
    await screen.findByText('รอบที่ 1');
    expect(screen.queryByRole('button', { name: 'เล่นรอบใหม่' })).toBeNull();
    expect(screen.getByRole('button', { name: 'ไปรอบล่าสุด' })).toBeTruthy();
  });

  it('ISK024_C7_closed_early', async () => {
    server({ games: { 'tok-closed': view() } });
    page('tok-closed', CLOSED_LOG);
    expect(await playButton()).toBeTruthy();
    await readyLine('พร้อมเล่นรอบใหม่ 0/3');
  });

  it('ISK024_C8_390px_and_gallery', () => {
    const css = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'ending.css'), 'utf8');
    expect(css).toMatch(/\.rematch__act[^{]*\{[^}]*min-height:\s*44px[^}]*min-width:\s*44px/);
    expect(css).toMatch(/\.rematch__act[^{]*\{[^}]*flex-wrap:\s*wrap|\.rematch[^{]*\{[^}]*flex-wrap:\s*wrap/);
    expect(css).not.toMatch(/\.rematch[^{]*\{[^}]*(#[0-9a-fA-F]{3,6}\b|rgb\()/);
    for (const id of ['ended-rematch', 'ended-rematch-round2', 'ended-old-round', 'ended-rematch-ai-down', 'ended-rematch-failed']) expect(scenarioById(id).screens).toContain('ending');
  });

  it('ISK024_C8_gallery_frame_shows_the_state', async () => {
    const uninstall = installMock({ timeScale: 0.01, latencyMs: 0 });
    try {
      render(<Gallery search="?screen=ending&scenario=ended-rematch" />);
      await screen.findByText('พร้อมเล่นรอบใหม่ 2/3');
      expect(screen.getByRole('button', { name: /เล่นรอบใหม่|ยกเลิก/ })).toBeTruthy();
    } finally {
      uninstall();
    }
  });

  it('ISK024_C9_reload_at_two_of_three', async () => {
    const sv = server({ games: { 'tok-old': view({}, [ME, 'm-bell']) }, ready: (b) => Response.json(view({}, b.ready ? [ME, 'm-bell'] : ['m-bell'])) });
    page();
    await readyLine('พร้อมเล่นรอบใหม่ 2/3');
    const cancel = screen.getByRole('button', { name: 'ยกเลิก' });
    expect(cancel.getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(cancel);
    await readyLine('พร้อมเล่นรอบใหม่ 1/3');
    expect(sv.bodies).toEqual([{ ready: false }]);
  });

  it('ISK024_C10_back_online_goes_to_latest_ISK105_C1_character_region_and_gameId', async () => {
    const sv = server({ games: { 'tok-old': view({ round: { roundNo: 1, previousGameId: null, latestGameId: 'g-2' } }), 'tok-new': NEW_ROUND } });
    localStorage.setItem('isekai.knownSessions', JSON.stringify([{ token: 'tok-old', gameId: ENDED_LOG.game.id }]));
    render(<App apiBaseUrl="" />);
    fireEvent.click(await screen.findByRole('button', { name: 'เกมของฉัน' }));
    fireEvent.click(await within(await screen.findByRole('region', { name: 'รายการเกม' })).findByRole('button', { name: /^ดูสรุป/ }));
    expect(screen.queryByRole('button', { name: 'เล่นรอบใหม่' })).toBeNull();
    fireEvent.click(await screen.findByRole('button', { name: 'ไปรอบล่าสุด' }));
    expect(await screen.findByRole('region', { name: 'สร้างตัวละคร' })).toBeTruthy();
    expect(count(sv, SESSION_CALL)).toBe(1);
    expect(loadKnownSessions()!.map((r) => r.token)).toEqual(expect.arrayContaining(['tok-new', 'tok-old']));
    expect(loadKnownSessions()!.find((r) => r.token === 'tok-new')?.gameId).toBe('g-2');
  });

  it('ISK024_C11_human_gm_409_and_single', async () => {
    // the Human GM has no button
    server({ games: { 'tok-old': view({ humanGm: true, you: { memberId: 'm-gm', role: 'gm' } }) } });
    page();
    await readyLine('พร้อมเล่นรอบใหม่ 0/3');
    expect(screen.queryByRole('button', { name: /เล่นรอบใหม่|ยกเลิก/ })).toBeNull();
    cleanup();

    // 409 not_latest_round: the next read says which round is the latest
    const sv2 = server({
      ready: () => {
        sv2.games['tok-old'] = view({ round: { roundNo: 1, previousGameId: null, latestGameId: 'g-2' } });
        return Response.json({ code: 'not_latest_round', message: 'ห้องนี้มีรอบใหม่แล้ว' }, { status: 409 });
      },
    });
    page();
    fireEvent.click(await playButton());
    await screen.findByRole('button', { name: 'ไปรอบล่าสุด' });
    expect(screen.queryByRole('button', { name: 'เล่นรอบใหม่' })).toBeNull();
    cleanup();

    // single: the press makes the round at once; the panel goes there without a socket event
    const single = view({ mode: 'single', members: members().slice(0, 1) });
    const sv3 = server({
      games: { 'tok-old': single },
      ready: () => {
        sv3.games['tok-old'] = { ...single, round: { roundNo: 1, previousGameId: null, latestGameId: 'g-2' } };
        return Response.json({ ...single, members: single.members.map((m) => ({ ...m, rematchReady: true })) });
      },
    });
    const enter = page();
    fireEvent.click(await playButton());
    await waitFor(() => expect(enter).toHaveBeenCalledTimes(1));
    expect(count(sv3, SESSION_CALL)).toBe(1);
  });
});
