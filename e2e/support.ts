import type { BrowserContext, Page } from '@playwright/test';
import { E2E_CREATE_CODE } from '../playwright.config.ts';

// ISK-159: a real game for the map journeys, made through the server's own HTTP routes (the Mock AI answers the loot
// and the GM), so the tests start in the play room. The web page then enters with the token like a returning player.
const SERVER = 'http://127.0.0.1:3100';
const TOKEN_KEY = 'isekai.sessionToken';

export interface Seat {
  token: string;
  memberId: string;
  name: string;
}

async function call<T>(method: string, path: string, token: string | null, body?: unknown): Promise<T> {
  const res = await fetch(`${SERVER}${path}`, {
    method,
    headers: { ...(body === undefined ? {} : { 'content-type': 'application/json' }), ...(token ? { authorization: `Bearer ${token}` } : {}) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`${method} ${path} -> ${res.status} ${text}`);
  return (text ? JSON.parse(text) : undefined) as T;
}

async function giveCharacter(seat: Seat, name: string, avatarId: string) {
  await call('POST', '/api/game/character', seat.token, {
    name,
    personality: 'ช่างสังเกต พูดน้อย',
    avatarId,
    appearanceTraits: { hairColor: 'black', hairStyle: 'long', eyes: 'blue', build: 'tall', outfit: 'traveler', feature: 'scar', extra: 'ถือย่ามผ้า' },
  });
  const rolled = await call<{ loot: { offer: { skills: { id: string }[]; items: { id: string }[] } } }>('POST', '/api/game/character/loot', seat.token);
  await call('POST', '/api/game/character/loot/choose', seat.token, { skillIds: [rolled.loot.offer.skills[0]!.id], itemIds: [rolled.loot.offer.items[0]!.id] });
}

/** A started online game. `humanGm`: the creator is the GM and the players A, B join; else A creates and B joins. */
export async function startGame(humanGm: boolean, players: 2 | 3 = 2): Promise<{ gm?: Seat; a: Seat; b: Seat; c?: Seat }> {
  const created = await call<{ token: string; member: { id: string }; game: { inviteCode: string } }>('POST', '/api/games', null, {
    createCode: E2E_CREATE_CODE,
    gameName: 'เกมทดสอบแมพ',
    mode: 'online',
    humanGm,
    name: humanGm ? 'จีเอ็ม' : 'นก',
    pin: '1234',
  });
  const owner: Seat = { token: created.token, memberId: created.member.id, name: humanGm ? 'จีเอ็ม' : 'นก' };
  const join = async (name: string): Promise<Seat> => {
    const j = await call<{ token: string; member: { id: string } }>('POST', '/api/join', null, { inviteCode: created.game.inviteCode, name, pin: '1111' });
    return { token: j.token, memberId: j.member.id, name };
  };
  const a = humanGm ? await join('นก') : owner;
  const b = await join('บี');
  const seats = [a, b];
  await giveCharacter(a, 'ลิน', 'avatar-01');
  await giveCharacter(b, 'ดาริน', 'avatar-05');
  if (players === 3) {
    const c = await join('ซี');
    await giveCharacter(c, 'เมฆา', 'avatar-09');
    seats.push(c);
  }
  for (const s of seats) await call('POST', '/api/game/ready', s.token, { ready: true });
  return { ...(humanGm ? { gm: owner } : {}), a, b, ...(seats[2] ? { c: seats[2] } : {}) };
}

/**
 * startGame, again (at most 6 games) while A was dealt the secret rift as a starting place: it has no pin on the picture
 * by design, so there is nothing to see or to press there.
 */
export async function startGameOnTheMap(humanGm: boolean): ReturnType<typeof startGame> {
  for (let round = 0; round < 5; round++) {
    const game = await startGame(humanGm);
    if ((await mapOf(game.a)).you?.placeId !== 'astral-rift') return game;
  }
  return startGame(humanGm);
}

/** The tab opens as this member (the token a returning player keeps). */
export async function enterAs(context: BrowserContext, seat: Seat): Promise<Page> {
  const page = await context.newPage();
  await page.addInitScript(([key, token]) => localStorage.setItem(key!, token!), [TOKEN_KEY, seat.token]);
  return page;
}

/** From the lobby of a started game into the play room (a reload lands in the room by itself once the player has been in). */
export async function intoRoom(page: Page): Promise<void> {
  await page.goto('/');
  const enter = page.getByRole('button', { name: 'เข้าห้องเล่น' });
  if (await enter.waitFor({ timeout: 10_000 }).then(() => true, () => false)) await enter.click();
  await page.getByRole('region', { name: 'ห้องเล่น' }).waitFor({ timeout: 20_000 });
  // the first time in: the "your starting place" dialog
  const start = page.getByRole('button', { name: 'เริ่มเล่น' });
  if (await start.waitFor({ timeout: 3_000 }).then(() => true, () => false)) await start.click();
}

export const mapOf = <T = MapJson>(seat: Seat, as?: string) => call<T>('GET', as ? `/api/game/map?as=${as}` : '/api/game/map', seat.token);

export interface MapJson {
  you: { placeId: string } | null;
  places: { id: string; tier: 'clear' | 'faint' | 'fog'; name: string | null; travel: { id: string; action: 'go' | 'infiltrate' | null } | null }[];
  people: { name: string | null; placeId: string }[];
}

/** A player sends this turn's action over a socket of their own, like a second tab (the move itself locks the mover: that is fine). */
export async function submitAction(seat: Seat, text = 'รอดูสถานการณ์'): Promise<void> {
  const ws = new WebSocket(`${SERVER.replace('http', 'ws')}/api/game/room`);
  await new Promise<void>((resolve, reject) => {
    ws.addEventListener('open', () => resolve(), { once: true });
    ws.addEventListener('error', () => reject(new Error('socket failed')), { once: true });
  });
  await new Promise<void>((resolve) => {
    const timer = setTimeout(resolve, 3_000);
    ws.addEventListener('message', (e) => {
      const m = JSON.parse(String(e.data)) as { type: string };
      if (m.type === 'ready') ws.send(JSON.stringify({ type: 'action', text, visibility: 'public' }));
      if (m.type === 'action_accepted' || m.type === 'action_rejected') {
        clearTimeout(timer);
        resolve();
      }
    });
    ws.send(JSON.stringify({ type: 'hello', token: seat.token, afterSeq: 0 }));
  });
  ws.close();
}

/** Polls `read` until `done`, at most `rounds` times 500 ms. */
export async function until<T>(read: () => Promise<T>, done: (v: T) => boolean, rounds = 40): Promise<T> {
  let v = await read();
  for (let i = 0; i < rounds && !done(v); i++) {
    await new Promise((r) => setTimeout(r, 500));
    v = await read();
  }
  return v;
}
