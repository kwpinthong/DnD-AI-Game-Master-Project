import { expect, test } from '@playwright/test';
import { E2E_CREATE_CODE } from '../playwright.config.ts';

// ISK-161 C6: the GM creates a Human GM game in the browser (the form loads the default scenario from the server),
// two players join and start it through the real HTTP routes, and a player who has never been to the secret place
// opens the travel sheet: the secret place is not there, by name or by id.
const SERVER = 'http://127.0.0.1:3100';
const TOKEN_KEY = 'isekai.sessionToken';
const RIFT = 'astral-rift';

interface Seat {
  token: string;
  name: string;
}

async function call<T>(method: string, path: string, token: string | null, body?: unknown, headers: Record<string, string> = {}): Promise<T> {
  const res = await fetch(`${SERVER}${path}`, {
    method,
    headers: { ...headers, ...(body === undefined ? {} : { 'content-type': 'application/json' }), ...(token ? { authorization: `Bearer ${token}` } : {}) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`${method} ${path} -> ${res.status} ${text}`);
  return (text ? JSON.parse(text) : undefined) as T;
}

async function joinAndReady(inviteCode: string, name: string, avatarId: string): Promise<Seat> {
  const { token } = await call<{ token: string }>('POST', '/api/join', null, { inviteCode, name, pin: '1111' });
  await call('POST', '/api/game/character', token, {
    name: `${name}-ตัวละคร`,
    personality: 'ช่างสังเกต พูดน้อย',
    avatarId,
    appearanceTraits: { hairColor: 'black', hairStyle: 'long', eyes: 'blue', build: 'tall', outfit: 'traveler', feature: 'scar', extra: 'ถือย่ามผ้า' },
  });
  const rolled = await call<{ loot: { offer: { skills: { id: string }[]; items: { id: string }[] } } }>('POST', '/api/game/character/loot', token);
  await call('POST', '/api/game/character/loot/choose', token, { skillIds: [rolled.loot.offer.skills[0]!.id], itemIds: [rolled.loot.offer.items[0]!.id] });
  return { token, name };
}

test('ISK_161_C6_create_game_then_travel_sheet_hides_secret_place', async ({ browser, page }) => {
  const scenario = await call<{ locations: { id: string; name: string }[] }>('GET', '/api/scenario/default', null, undefined, {
    'x-create-code': encodeURIComponent(E2E_CREATE_CODE),
  });
  const riftName = scenario.locations.find((l) => l.id === RIFT)!.name;

  // the GM creates the game in the browser; the scenario step shows the default scenario loaded from the server
  await page.goto('/');
  await page.getByRole('button', { name: 'สร้างเกม', exact: true }).click();
  await page.getByLabel('Create code').fill(E2E_CREATE_CODE);
  await page.getByLabel('ชื่อเกม').fill('เกมทดสอบที่ลับ');
  await page.getByLabel(/มี GM คน/).check();
  await page.getByRole('button', { name: 'แก้ scenario' }).click();
  const editor = page.getByRole('region', { name: 'แก้ scenario' });
  await expect(editor).toBeVisible({ timeout: 15_000 });
  for (const place of scenario.locations) await expect(editor.getByText(place.name).first()).toBeVisible();
  await page.getByRole('button', { name: 'กลับไปฟอร์ม' }).first().click();
  await page.getByLabel('ชื่อผู้เล่นของคุณ').fill('จีเอ็ม');
  await page.getByLabel('PIN ของคุณ').fill('1234');
  await page.getByRole('button', { name: 'สร้างเกมและรับโค้ด' }).click();
  await expect(page.getByRole('region', { name: 'ห้องรอ' })).toBeVisible({ timeout: 15_000 });
  const inviteCode = (await page.locator('.invite__code').innerText()).replace(/-/g, '').trim();

  // two players join and get ready (the game starts); pick one who was not dealt the secret place as a start
  const players = [await joinAndReady(inviteCode, 'นก', 'avatar-01'), await joinAndReady(inviteCode, 'บี', 'avatar-05')];
  for (const p of players) await call('POST', '/api/game/ready', p.token, { ready: true });
  const placeOf = async (p: Seat) => (await call<{ you: { placeId: string } | null }>('GET', '/api/game/map', p.token)).you?.placeId;
  let player: Seat | undefined;
  for (const p of players) if ((await placeOf(p)) !== RIFT && !player) player = p;
  expect(player, 'both players started at the secret place (1% each): run again').toBeDefined();

  // the player opens the travel sheet in their own tab
  const context = await browser.newContext();
  const tab = await context.newPage();
  await tab.addInitScript(([key, token]) => localStorage.setItem(key!, token!), [TOKEN_KEY, player!.token]);
  await tab.goto('/');
  const enter = tab.getByRole('button', { name: 'เข้าห้องเล่น' });
  if (await enter.waitFor({ timeout: 10_000 }).then(() => true, () => false)) await enter.click();
  await tab.getByRole('region', { name: 'ห้องเล่น' }).waitFor({ timeout: 20_000 });
  const begin = tab.getByRole('button', { name: 'เริ่มเล่น' });
  if (await begin.waitFor({ timeout: 3_000 }).then(() => true, () => false)) await begin.click();

  const travelJson = tab.waitForResponse((r) => r.url().includes('/api/game/travel'));
  await tab.locator('.play-place__travel').first().click();
  const sheet = tab.getByRole('dialog', { name: 'เดินทาง' });
  await expect(sheet.locator('.play-travel__dest').first()).toBeVisible({ timeout: 15_000 });
  const json = await (await travelJson).text();
  expect(json).not.toContain(RIFT);
  expect(json).not.toContain(riftName);
  await expect(sheet).not.toContainText(riftName);
  await context.close();
});
