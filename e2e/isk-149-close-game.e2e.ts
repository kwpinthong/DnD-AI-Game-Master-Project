import { expect, test } from '@playwright/test';
import { E2E_CREATE_CODE } from '../playwright.config.ts';

const ADMIN_CODE = 'e2e-admin-password'; // same test value as the server env in playwright.config.ts
const GAME = 'เกมทดสอบปิด';
const REASON = 'ทดสอบปิด';

// ISK_149_C7_close_game_journey: a 2-player game (set up through the API) -> admin login -> เกม tab -> close it
// (type the name + reason) -> the player's page shows the closed modal with the reason; the admin row says ปิดโดยผู้ดูแล.
test('ISK_149_C7_close_game_journey', async ({ browser, request }) => {
  const created = await request.post('/api/games', {
    data: { createCode: E2E_CREATE_CODE, gameName: GAME, mode: 'online', humanGm: false, name: 'อรุณ', pin: '1111' },
  });
  expect(created.status()).toBe(200);
  const { token: tokenA, game } = (await created.json()) as { token: string; game: { inviteCode: string } };
  const joined = await request.post('/api/join', { data: { inviteCode: game.inviteCode, name: 'บุษบา', pin: '2222' } });
  expect(joined.status()).toBe(200);
  const { token: tokenB } = (await joined.json()) as { token: string };

  // One browser context per person: the session lives in localStorage (shared by every tab of a context).
  const players = [];
  for (const token of [tokenA, tokenB]) {
    const context = await browser.newContext();
    await context.addInitScript((t) => localStorage.setItem('isekai.sessionToken', t), token);
    const page = await context.newPage();
    await page.goto('/');
    await expect(page.getByText(GAME).first()).toBeVisible();
    players.push({ context, page });
  }

  const adminContext = await browser.newContext();
  const admin = await adminContext.newPage();
  await admin.goto('/admin');
  await admin.getByLabel('admin code').fill(ADMIN_CODE);
  await admin.getByRole('button', { name: 'เข้า dashboard' }).click();
  await admin.getByRole('link', { name: 'เกมทั้งหมด', exact: true }).or(admin.getByRole('button', { name: 'เกมทั้งหมด', exact: true })).first().click();
  await admin.getByRole('button', { name: `ปิดเกม ${GAME}` }).click();

  const dialog = admin.getByRole('dialog').or(admin.getByRole('alertdialog'));
  await dialog.getByLabel('พิมพ์ชื่อเกมเพื่อยืนยัน').fill(`  ${GAME} `);
  await dialog.getByLabel('เหตุผล (ไม่บังคับ)').fill(REASON);
  await dialog.getByRole('button', { name: 'ยืนยันปิดเกม' }).click();

  for (const { page } of players) {
    const modal = page.getByRole('alertdialog');
    await expect(modal).toContainText('เกมถูกปิดโดยผู้ดูแล');
    await expect(modal).toContainText(REASON);
  }
  await expect(admin.getByText('ปิดโดยผู้ดูแล').first()).toBeVisible();
  await expect(admin.getByRole('button', { name: `ปิดเกม ${GAME}` })).toHaveCount(0);

  for (const { context } of players) await context.close();
  await adminContext.close();
});
