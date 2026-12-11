// ISK-201: the skill dialog of UI-P2 ([role=dialog]) against the app's [data-design=skill-dialog], with Luminous Strike hovered.
import { expect, test, type Page } from '@playwright/test';
import { box, compareRegion } from './compare.ts';

const viewport = { width: 1366, height: 900 };
const APP = '[data-design=skill-dialog]';

const openAndHover = async (page: Page) => {
  await page.getByRole('button', { name: 'ใช้สกิล' }).click();
  await page.locator(APP).getByRole('button', { name: 'Luminous Strike' }).hover();
};

test('ISK-201_C3_skill_dialog_compare', async ({ page }) => {
  const r = await compareRegion({
    id: 'ISK-201',
    name: 'skill-dialog-1366',
    design: { file: 'UI-P2.html', viewport, selector: '[role=dialog]' },
    app: { scenario: 'design-play', viewport, selector: APP, before: openAndHover },
  });
  expect(Math.abs(r.size.w - 560)).toBeLessThanOrEqual(2);
  expect(Math.abs(r.size.h - 664)).toBeLessThanOrEqual(2);
  expect(r.diffPct).toBeLessThanOrEqual(2);

  // where it floats: x 330, y 86 (the design's own box, measured on the app page)
  await page.setViewportSize(viewport);
  await page.goto('/dev/gallery?screen=play-action&scenario=design-play&bare=1');
  await page.getByText('เชื่อมต่อแล้ว').first().waitFor();
  await openAndHover(page);
  const b = await box(page, APP);
  expect(Math.abs(b.x - 330)).toBeLessThanOrEqual(4);
  expect(Math.abs(b.y - 86)).toBeLessThanOrEqual(4);
});
