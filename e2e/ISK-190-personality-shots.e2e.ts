import { mkdirSync } from 'node:fs';
import { expect, test } from '@playwright/test';

const ADMIN_CODE = 'e2e-admin-password'; // same test value as the server env in playwright.config.ts
const OUT = 'docs/evidence/shots/ISK-190';

async function openPersonality(page: import('@playwright/test').Page, width: number, height: number) {
  await page.setViewportSize({ width, height });
  await page.goto('/admin');
  if (await page.getByLabel('admin code').isVisible()) {
    await page.getByLabel('admin code').fill(ADMIN_CODE);
    await page.getByRole('button', { name: 'เข้า dashboard' }).click();
  }
  await page.locator('nav.admin__nav').getByRole('button', { name: 'ข้อมูลเกม', exact: true }).click();
  if (width < 600) await page.getByRole('combobox', { name: 'ชุดข้อมูลเกม' }).selectOption('Personality_Options');
  else await page.getByRole('button', { name: /^คลังบุคลิก/ }).click();
}
const noOverflow = (page: import('@playwright/test').Page) => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

// ISK-190_C5: the personality library at 1366 and 390 px: readable, no sideways scroll, phone buttons >= 44px.
test('ISK-190_C5_personality_set_shots', async ({ page }) => {
  mkdirSync(OUT, { recursive: true });
  await openPersonality(page, 1366, 768);
  await expect(page.getByRole('table', { name: 'ตาราง Personality_Options' })).toBeVisible();
  expect(await noOverflow(page)).toBe(true);
  await page.screenshot({ path: `${OUT}/desktop-table.png` });

  await openPersonality(page, 390, 844);
  const list = page.getByRole('list', { name: 'ตาราง Personality_Options' });
  await expect(list).toBeVisible();
  expect(await noOverflow(page)).toBe(true);
  const cards = list.getByRole('button');
  expect(await cards.count()).toBe(48);
  expect(await cards.evaluateAll((els) => els.filter((e) => e.getBoundingClientRect().height < 44).length)).toBe(0);
  await page.screenshot({ path: `${OUT}/mobile-list.png` });

  await cards.first().click();
  for (const name of ['กลับ', 'บันทึก', 'ยกเลิก']) {
    const box = await page.getByRole('button', { name, exact: true }).boundingBox();
    expect(box!.height, name).toBeGreaterThanOrEqual(44);
  }
  expect(await noOverflow(page)).toBe(true);
  await page.screenshot({ path: `${OUT}/mobile-form.png` });
});
