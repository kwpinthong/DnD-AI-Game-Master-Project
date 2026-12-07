// ISK-138: create game + waiting room as the E2 / E4 mockups (radio cards, locked values as text, load error, copy toast).
import { AVATAR_PRESETS, GameView } from '@isekai/protocol';
import { CONTRACT_FIXTURES as F } from '@isekai/protocol/contract';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CreateGameForm } from '../src/CreateGameForm.tsx';
import { Lobby } from '../src/Lobby.tsx';
import { TonePicker } from '../src/TonePicker.tsx';
import { npcDialogueText, toneText } from '../src/ui/strings.ts';
import type { GameTone } from '@isekai/protocol';

const noop = () => {};
const ME = 'm-nok';
const game = (patch: Partial<GameView> = {}): GameView => ({
  ...GameView.parse(F.GameView[0]),
  id: 'g-1',
  tone: 'B',
  npcDialogue: 'high',
  inviteCode: 'K7Q2MX',
  status: 'lobby',
  you: { memberId: ME, role: 'player' },
  members: [
    { id: ME, name: 'นก', role: 'player', ready: false, hasCharacter: true },
    { id: 'm-bel', name: 'เบล', role: 'player', ready: true, hasCharacter: true },
  ],
  players: { count: 2, min: 2, max: 6 },
  startBlockers: [],
  closed: null,
  ...patch,
});

type Route = (init: RequestInit | undefined) => Response | Promise<Response>;
function stubApi(routes: Record<string, Route>) {
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const method = init?.method ?? 'GET';
    const key = Object.keys(routes).find((k) => k === `${method} ${new URL(url, 'http://x').pathname}`);
    if (!key) throw new TypeError(`no route ${method} ${url}`);
    return routes[key]!(init);
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

beforeEach(() => {
  sessionStorage.clear();
  localStorage.clear();
  vi.stubGlobal('WebSocket', class { readyState = 0; send() {} close() {} });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function Controlled() {
  const [tone, setTone] = useState<GameTone | undefined>(undefined);
  return <TonePicker value={tone} onChange={setTone} />;
}
const radios = (group: string) => within(screen.getByRole('radiogroup', { name: group })).getAllByRole('radio') as HTMLInputElement[];

describe('ISK-138 pregame pages', () => {
  it('ISK-138_C1_tone options are radio cards that select by click and by arrow key', () => {
    render(<Controlled />);
    const [first, second] = radios(toneText.group);
    fireEvent.click(second!);
    expect(second!.checked).toBe(true);
    expect(second!.closest('label')!.classList.contains('selected')).toBe(true);
    expect(first!.closest('label')!.classList.contains('radio-card')).toBe(true);
    first!.focus();
    fireEvent.click(first!);
    fireEvent.keyDown(first!, { key: 'ArrowRight' });
    expect(radios(toneText.group)[1]!.checked).toBe(true);
  });

  it('ISK-138_C2_the payload carries the chosen tone, NPC dialogue and noStyle', async () => {
    const created = { token: 't', expiresAt: '2026-12-22T12:00:00.000Z', member: { id: ME, gameId: 'g-1', name: 'ต้น' }, game: game() };
    const fetchMock = stubApi({ 'POST /api/games': () => Response.json(created) });
    const onCreated = vi.fn();
    render(<CreateGameForm apiBaseUrl="" onCreated={onCreated} onBack={noop} />);
    for (const [label, value] of [['Create code', 'ลับเฉพาะ'], ['ชื่อเกม', 'เมืองของ GM'], ['ชื่อผู้เล่นของคุณ', 'ต้น'], ['PIN ของคุณ', '1234']] as const) {
      const input = screen.getByLabelText(label);
      fireEvent.change(input, { target: { value } });
      fireEvent.blur(input);
    }
    fireEvent.click(radios(toneText.group)[1]!);
    fireEvent.click(radios(npcDialogueText.group)[0]!);
    fireEvent.click(screen.getByLabelText('ไม่ต้องเก็บสไตล์ของฉัน'));
    fireEvent.click(screen.getByRole('button', { name: 'สร้างเกมและรับโค้ด' }));
    await waitFor(() => expect(onCreated).toHaveBeenCalled());
    const body = JSON.parse(String((fetchMock.mock.calls[0]![1] as RequestInit).body));
    expect(body).toMatchObject({
      createCode: 'ลับเฉพาะ',
      gameName: 'เมืองของ GM',
      name: 'ต้น',
      pin: '1234',
      mode: 'online',
      tone: toneText.tones[1].value,
      npcDialogue: npcDialogueText.levels[0].value,
      noStyle: true,
    });
  });

  it('ISK-138_C3_an empty game name shows its error under the field and blocks create without a call', () => {
    const fetchMock = stubApi({});
    render(<CreateGameForm apiBaseUrl="" onCreated={noop} onBack={noop} />);
    const name = screen.getByLabelText('ชื่อเกม');
    fireEvent.blur(name);
    expect(name.closest('.field')!.querySelector('.field-error')?.textContent).toBeTruthy();
    expect((screen.getByRole('button', { name: 'สร้างเกมและรับโค้ด' }) as HTMLButtonElement).disabled).toBe(true);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('ISK-138_C4_locked tone is text; own row has own avatar, others a placeholder', async () => {
    const me = { ...F.CharacterResponse[2]!.character!, avatarId: 'avatar-03' };
    stubApi({
      'GET /api/game': () => Response.json(game()),
      'GET /api/game/character': () => Response.json({ character: me }),
    });
    render(<Lobby apiBaseUrl="" token="tok" onSessionLost={noop} pollMs={60_000} />);
    expect(await screen.findByText(`โทน: ${toneText.tones[1].label}`)).toBeTruthy();
    expect(screen.queryAllByRole('radio')).toHaveLength(0);
    const list = screen.getByRole('list', { name: 'สมาชิก' });
    const alt = AVATAR_PRESETS.find((p) => p.id === 'avatar-03')!.alt;
    const own = within(list).getByText('(คุณ)').closest('li')!;
    await waitFor(() => expect(within(own).getByRole('img', { name: alt })).toBeTruthy());
    const other = within(list).getByText('เบล').closest('li')!;
    expect(within(other).queryAllByRole('img')).toHaveLength(0);
  });

  it('ISK-138_C5_a failed load shows ErrorState with ลองใหม่; copying the code shows a toast', async () => {
    let up = false;
    stubApi({
      'GET /api/game': () => (up ? Response.json(game()) : Response.error()),
      'GET /api/game/character': () => Response.json({ character: F.CharacterResponse[2]!.character }),
    });
    const writeText = vi.fn(async () => {});
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
    render(<Lobby apiBaseUrl="" token="tok" onSessionLost={noop} pollMs={60_000} />);
    const retry = await screen.findByRole('button', { name: 'ลองใหม่' });
    expect(screen.getByRole('alert')).toBeTruthy();
    up = true;
    fireEvent.click(retry);
    fireEvent.click(await screen.findByRole('button', { name: 'คัดลอก' }));
    const toast = await screen.findByText(/คัดลอกโค้ด .* แล้ว/);
    expect(toast.closest('[role="status"]')).toBeTruthy();
  });
});
