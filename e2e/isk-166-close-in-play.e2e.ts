import { expect, test, type APIRequestContext } from '@playwright/test';
import { E2E_CREATE_CODE } from '../playwright.config.ts';

const ADMIN_CODE = 'e2e-admin-password'; // same test value as the server env in playwright.config.ts
const GAME = 'เกมปิดขณะเล่น';
const REASON = 'ทดสอบปิด';
const PLAY = 'section.play'; // PlayRoom's root (aria-label = the play room)

/** One player's way to Play through the API: character -> loot (roll, choose) -> ready. Every step must answer 2xx. */
async function setUp(request: APIRequestContext, token: string, name: string) {
  const auth = { Authorization: `Bearer ${token}` };
  const step = async (label: string, send: () => Promise<{ ok(): boolean; status(): number; text(): Promise<string> }>) => {
    const res = await send();
    expect(res.ok(), `${name}: ${label} -> ${res.status()} ${await res.text()}`).toBe(true);
    return res;
  };
  const options = (await (await request.get('/api/appearance-options')).json()) as { categories: Record<string, { id: string }[]> };
  const first = (c: string) => options.categories[c]![0]!.id;
  const looks = {
    avatarId: 'avatar-01',
    appearanceTraits: { hairColor: first('hairColor'), hairStyle: first('hairStyle'), eyes: first('eyes'), build: first('build'), outfit: first('outfit'), feature: first('feature') },
  };
  await step('character', () => request.post('/api/game/character', { headers: auth, data: { name: `${name}ผู้กล้า`, personality: 'ใจเย็น', ...looks } }));
  const rolled = await step('loot', () => request.post('/api/game/character/loot', { headers: auth }));
  const offer = ((await rolled.json()) as { loot: { offer: { skills: { id: string }[]; items: { id: string }[] } | null } }).loot.offer;
  expect(offer, `${name}: loot_no_offer`).not.toBeNull();
  await step('loot/choose', () => request.post('/api/game/character/loot/choose', { headers: auth, data: { skillIds: [offer!.skills[0]!.id], itemIds: [offer!.items[0]!.id] } }));
  await step('ready', () => request.post('/api/game/ready', { headers: auth, data: { ready: true } }));
}

// ISK_166_C1_close_in_play: both players are inside Play when the admin closes the game, so the modal comes from the
// socket's closed event (no reload), not from GET /api/game (the lobby path is ISK_149_C7).
test('ISK_166_C1_close_in_play', async ({ browser, request }) => {
  const created = await request.post('/api/games', {
    data: { createCode: E2E_CREATE_CODE, gameName: GAME, mode: 'online', humanGm: false, name: 'อรุณ', pin: '1111' },
  });
  expect(created.status()).toBe(200);
  const { token: tokenA, game } = (await created.json()) as { token: string; game: { inviteCode: string } };
  const joined = await request.post('/api/join', { data: { inviteCode: game.inviteCode, name: 'บุษบา', pin: '2222' } });
  expect(joined.status()).toBe(200);
  const { token: tokenB } = (await joined.json()) as { token: string };

  await setUp(request, tokenA, 'อรุณ');
  await setUp(request, tokenB, 'บุษบา'); // the second ready starts the game

  const players = [];
  for (const token of [tokenA, tokenB]) {
    const context = await browser.newContext();
    await context.addInitScript((t) => localStorage.setItem('isekai.sessionToken', t), token);
    const page = await context.newPage();
    await page.goto('/');
    await page.getByRole('button', { name: 'เข้าห้องเล่น' }).click(); // a started game opens in the lobby first
    await expect(page.locator(PLAY), 'player is in Play').toBeVisible({ timeout: 20_000 });
    players.push({ context, page });
  }

  const adminContext = await browser.newContext();
  const admin = await adminContext.newPage();
  await admin.goto('/admin');
  await admin.getByLabel('admin code').fill(ADMIN_CODE);
  await admin.getByRole('button', { name: 'เข้า dashboard' }).click();
  await admin.getByRole('link', { name: 'เกมทั้งหมด', exact: true }).or(admin.getByRole('button', { name: 'เกมทั้งหมด', exact: true })).first().click();
  await admin.getByRole('button', { name: `ปิดเกม ${GAME}` }).click();

  const dialog = admin.getByRole('alertdialog');
  await dialog.getByLabel('พิมพ์ชื่อเกมเพื่อยืนยัน').fill(`  ${GAME} `);
  await dialog.getByLabel('เหตุผล (ไม่บังคับ)').fill(REASON);
  await dialog.getByRole('button', { name: 'ยืนยันปิดเกม' }).click();

  // No page.reload(): the players were already in Play, so only the socket can have told them.
  for (const { page } of players) {
    const modal = page.getByRole('alertdialog');
    await expect(modal).toContainText('เกมถูกปิดโดยผู้ดูแล');
    await expect(modal).toContainText(REASON);
  }
  await expect(admin.getByText('ปิดโดยผู้ดูแล').first()).toBeVisible();

  for (const { context } of players) await context.close();
  await adminContext.close();
});
