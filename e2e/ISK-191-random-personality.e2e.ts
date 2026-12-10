import { mkdirSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { E2E_CREATE_CODE } from '../playwright.config.ts';

const OUT = 'docs/evidence/shots/ISK-191';
const TOKEN_KEY = 'isekai.sessionToken';

/** Create a game (as isk-169) and open the character page from the lobby. */
async function openCharacterPage(page: Page, name: string) {
  await page.goto('/');
  await page.getByRole('button', { name: 'สร้างเกม', exact: true }).click();
  await page.getByLabel('Create code').fill(E2E_CREATE_CODE);
  await page.getByLabel('ชื่อเกม').fill('e2e game');
  await page.getByLabel('ชื่อผู้เล่นของคุณ').fill(name);
  await page.getByLabel('PIN ของคุณ').fill('1234');
  await page.getByRole('button', { name: 'สร้างเกมและรับโค้ด' }).click();
  await expect(page.getByRole('region', { name: 'ห้องรอ' })).toBeVisible({ timeout: 15_000 });
  await page.getByRole('button', { name: /สร้างตัวละคร/ }).click();
  await expect(page.getByLabel('ชื่อจริง')).toBeVisible();
}

// ISK-191_C9: lobby -> create character -> random looks + random personality -> save -> the server keeps the same text, page on the loot step.
test('ISK-191_C9_random_personality_journey', async ({ page }) => {
  await openCharacterPage(page, 'e2e-rand');
  await page.getByLabel('ชื่อจริง').fill('คิวเทสต์');
  await page.getByRole('button', { name: 'สุ่ม', exact: true }).click();
  const box = page.getByRole('textbox', { name: 'บุคลิก' });
  await expect(page.getByRole('button', { name: 'สุ่มบุคลิก' })).toBeEnabled();
  await page.getByRole('button', { name: 'สุ่มบุคลิก' }).click();
  const text = await box.inputValue();
  expect(text.length).toBeGreaterThan(0);
  expect([...text].length).toBeLessThanOrEqual(483);
  await page.getByRole('button', { name: 'ถัดไป: ของติดตัว' }).click();
  await expect(page.getByRole('region', { name: 'ขั้นของติดตัว' })).toBeVisible({ timeout: 15_000 });

  const token = await page.evaluate((key) => localStorage.getItem(key), TOKEN_KEY);
  const answer = await page.request.get('/api/game/character', { headers: { authorization: `Bearer ${token}` } });
  expect(answer.ok()).toBe(true);
  expect((await answer.json()).character.personality).toBe(text);
});

const noOverflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

// ISK-191_C10: the identity step after a roll and with the confirm dialog open, at 1366 and 390 px.
for (const [width, height, tag] of [[1366, 768, 'desktop'], [390, 844, 'mobile']] as const) {
  test(`ISK-191_C10_shots_${tag}`, async ({ page }) => {
    mkdirSync(OUT, { recursive: true });
    await page.setViewportSize({ width, height });
    await openCharacterPage(page, `e2e-shot-${tag}`);
    const roll = page.getByRole('button', { name: 'สุ่มบุคลิก' });
    const box = page.getByRole('textbox', { name: 'บุคลิก' });
    await expect(roll).toBeEnabled();
    await roll.click();
    await expect(box).not.toHaveValue('');

    const check = async () => {
      expect(await noOverflow(page)).toBe(true);
      const b = (await roll.boundingBox())!;
      const t = (await box.boundingBox())!;
      expect(b.y + b.height <= t.y || t.y + t.height <= b.y || b.x + b.width <= t.x || t.x + t.width <= b.x, 'button and textbox overlap').toBe(true);
      if (width < 600) expect(b.height).toBeGreaterThanOrEqual(44);
      expect(t.x + t.width).toBeLessThanOrEqual(width);
    };
    await check();
    await page.screenshot({ path: `${OUT}/${tag}-after-roll-${width}.png`, fullPage: true });

    await box.fill(`${await box.inputValue()} และรักแมว`);
    await roll.click();
    const dialog = page.getByRole('alertdialog', { name: 'แทนบุคลิกที่พิมพ์ไว้?' });
    await expect(dialog).toBeVisible();
    expect(await noOverflow(page)).toBe(true);
    for (const name of ['แทนเลย', 'เก็บของเดิม']) {
      const d = (await dialog.getByRole('button', { name }).boundingBox())!;
      if (width < 600) expect(d.height, name).toBeGreaterThanOrEqual(44);
    }
    await page.screenshot({ path: `${OUT}/${tag}-dialog-${width}.png` });
  });
}
