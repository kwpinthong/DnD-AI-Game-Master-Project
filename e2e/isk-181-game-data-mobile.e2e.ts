import { expect, test } from '@playwright/test';

const ADMIN_CODE = 'e2e-admin-password'; // same test value as the server env in playwright.config.ts
const SHOTS = process.env.ISK181_SHOTS; // set to a directory to also save the screenshots

// ISK-181_C5: game data on a 390px phone: set dropdown, one card per row, full-screen form; buttons stay 44px tall.
test('ISK-181_C5_game_data_phone', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/admin');
  await page.getByLabel('admin code').fill(ADMIN_CODE);
  await page.getByRole('button', { name: 'เข้า dashboard' }).click();
  await page.locator('nav.admin__nav').getByRole('button', { name: 'ข้อมูลเกม', exact: true }).click();
  await page.getByRole('combobox', { name: 'ชุดข้อมูลเกม' }).selectOption('Ability');
  const list = page.getByRole('list', { name: 'ตาราง Ability' });
  await expect(list).toBeVisible();
  await expect(list.getByRole('button', { name: /^(ทำสำเนา|ลบ)/ })).toHaveCount(0);
  const cards = list.getByRole('button');
  const small = await cards.evaluateAll((els) => els.filter((e) => e.getBoundingClientRect().height < 44).length);
  expect(small).toBe(0);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/list-390.png`, fullPage: true });

  await cards.first().click();
  await expect(page.getByRole('button', { name: 'กลับ' })).toBeVisible();
  for (const name of ['กลับ', 'บันทึก', 'ยกเลิก']) {
    const box = await page.getByRole('button', { name, exact: true }).boundingBox();
    expect(box!.height, name).toBeGreaterThanOrEqual(44);
  }
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/form-390.png`, fullPage: true });
});
