// ISK-205: the send bar sits at the bottom of the middle column; the skill dialog shows [ใช้ <สกิล>] without scrolling.
import { expect, test, type Page } from '@playwright/test';
import { box } from './compare.ts';

const viewport = { width: 1366, height: 900 };
const FEED = '[data-design=feed]';
const BAR = '[data-design=action-bar]';

async function open(page: Page, scenario: string) {
  await page.setViewportSize(viewport);
  await page.goto(`/dev/gallery?screen=play-action&scenario=${scenario}&bare=1`);
  await page.getByText('เชื่อมต่อแล้ว').first().waitFor();
}
const bottom = async (page: Page, sel: string) => {
  const b = await box(page, sel);
  return b.y + b.height;
};

test('ISK-205_C1_bar_at_column_bottom', async ({ page }) => {
  await open(page, 'design-play');
  const feed = await bottom(page, FEED);
  expect(Math.abs(feed - 882)).toBeLessThanOrEqual(1);
  const bar = await bottom(page, BAR);
  expect(Math.abs(bar - (feed - 19))).toBeLessThanOrEqual(2);
  expect(Math.abs(bar - 863)).toBeLessThanOrEqual(2);
  await open(page, 'normal');
  const feed2 = await bottom(page, FEED);
  expect(Math.abs((await bottom(page, BAR)) - (feed2 - 19))).toBeLessThanOrEqual(2);
});

test('ISK-205_C2_bar_top_offset', async ({ page }) => {
  await open(page, 'design-play');
  const dy = (await box(page, BAR)).y - (await box(page, FEED)).y;
  expect(Math.abs(dy - 641)).toBeLessThanOrEqual(2);
});

test('ISK-205_C3_use_button_in_view_and_focused', async ({ page }) => {
  await open(page, 'design-play');
  await page.getByRole('button', { name: 'ใช้สกิล' }).click();
  await page.locator('[data-design=skill-dialog]').getByRole('button', { name: 'Luminous Strike', exact: true }).click();
  const use = page.getByRole('button', { name: 'ใช้ Luminous Strike' });
  const b = await use.boundingBox();
  const body = await page.locator('.skill-dlg__body').boundingBox();
  if (!b || !body) throw new Error('no box');
  expect(b.y).toBeGreaterThanOrEqual(body.y - 1);
  expect(b.y + b.height).toBeLessThanOrEqual(body.y + body.height + 1);
  expect(b.y + b.height).toBeLessThanOrEqual(900);
  await expect(use).toBeFocused();
  await use.click();
  await expect(page.locator('[data-design=skill-dialog]')).toHaveCount(0);
  const text = page.getByRole('textbox', { name: 'พิมพ์สิ่งที่จะทำ' });
  expect(await text.inputValue()).toMatch(/^ใช้ Luminous Strike: /);
});
