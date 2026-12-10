import { expect, test } from '@playwright/test';

const ADMIN_CODE = 'e2e-admin-password'; // same test value as the server env in playwright.config.ts
const SHOTS = process.env.ISK167_SHOTS; // set to a directory to also save the screenshots

// ISK_167_C5_nav_scrolls_390: on a phone every admin tab keeps its full text and the bar scrolls sideways.
test('ISK_167_C5_nav_scrolls_390', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/admin');
  await page.getByLabel('admin code').fill(ADMIN_CODE);
  await page.getByRole('button', { name: 'เข้า dashboard' }).click();

  const nav = page.locator('nav.admin__nav');
  const buttons = nav.getByRole('button');
  await expect(buttons).toHaveCount(8);
  for (let i = 0; i < 8; i++) {
    const fits = await buttons.nth(i).evaluate((el) => el.scrollWidth <= el.clientWidth);
    expect(fits, `tab ${i} text fits`).toBe(true);
  }
  expect(await nav.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true);
  await nav.evaluate((el) => { el.scrollLeft = el.scrollWidth; });
  const last = buttons.last();
  await expect(last).toHaveText('ฟีดแบ็ก');
  await expect(last).toBeInViewport();
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/nav-scrolled-end-390.png` });

  await nav.evaluate((el) => { el.scrollLeft = 0; });
  await nav.getByRole('button', { name: 'เกมทั้งหมด', exact: true }).click();
  await page.waitForTimeout(500);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/games-390.png` });
});
