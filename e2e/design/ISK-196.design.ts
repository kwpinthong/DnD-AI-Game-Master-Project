// ISK-196: the desktop top bar and the three-column frame of the Play room against mockup UI-P1.
import { expect, test } from '@playwright/test';
import { box, compareRegion } from './compare.ts';

const viewport = { width: 1366, height: 900 };
const P1 = { file: 'UI-P1.html', viewport };
const APP = { scenario: 'design-play', viewport };

test('ISK-196_C3_topbar_compare', async () => {
  const r = await compareRegion({ id: 'ISK-196', name: 'topbar-1366', design: { ...P1, selector: 'header.top' }, app: { ...APP, selector: '[data-design=topbar]' } });
  expect(r.size).toEqual({ w: 1366, h: 64 });
  expect(r.diffPct).toBeLessThanOrEqual(2);
});

test('ISK-196_C4_main_and_columns_boxes', async ({ page }) => {
  const near = (a: number, b: number) => expect(Math.abs(a - b), `${a} vs ${b}`).toBeLessThanOrEqual(2);
  const sel: [string, string][] = [
    ['main', '[data-design=play-main]'],
    ['main > aside:first-of-type', '[data-design=play-main] > :nth-child(1)'],
    ['main > section', '[data-design=play-main] > :nth-child(2)'],
    ['main > aside:last-of-type', '[data-design=play-main] > :nth-child(3)'],
  ];
  await page.setViewportSize(viewport);
  await page.goto(`file://${process.cwd()}/docs/design/ui-v1/html/UI-P1.html`);
  const want = [];
  for (const [d] of sel) want.push(await box(page, d));
  await page.goto('/dev/gallery?screen=play-action&scenario=design-play&bare=1');
  await page.locator('[data-design=play-main]').waitFor();
  await expect(page.getByText('หุบเขาเถ้าถ่าน').first()).toBeVisible();
  for (const [i, [, a]] of sel.entries()) {
    const got = await box(page, a);
    for (const k of ['x', 'y', 'width', 'height'] as const) near(got[k], want[i]![k]);
  }
  expect((await box(page, '[data-design=play-main] > :nth-child(1)')).height).toBeGreaterThan(790);
});
