// ISK-197: the party column (the left aside of UI-P1) against the app's [data-design=party].
import { expect, test, type Page } from '@playwright/test';
import { box, compareRegion } from './compare.ts';

const viewport = { width: 1366, height: 900 };
const P1 = { file: 'UI-P1.html', viewport };
const APP = { scenario: 'design-play', viewport };
const ASIDE = 'main > aside:first-of-type';

const openDesign = async (page: Page) => {
  await page.setViewportSize(viewport);
  await page.goto(`file://${process.cwd()}/docs/design/ui-v1/html/UI-P1.html`);
};
const openApp = async (page: Page) => {
  await page.setViewportSize(viewport);
  await page.goto('/dev/gallery?screen=play-action&scenario=design-play&bare=1');
  await page.locator('[data-design=party-row]').nth(3).waitFor();
  await expect(page.getByText('หุบเขาเถ้าถ่าน').first()).toBeVisible();
};

test('ISK-197_C3_row_boxes', async ({ page }) => {
  await openDesign(page);
  const want = [];
  for (let i = 1; i <= 4; i++) want.push(await box(page, `${ASIDE} li:nth-child(${i})`));
  await openApp(page);
  const got = [];
  for (let i = 1; i <= 4; i++) got.push(await box(page, `[data-design=party-row]:nth-of-type(${i})`));
  expect(await page.locator('[data-design=party-row]').count()).toBe(4);
  for (const g of got) expect(Math.abs(g.height - got[0]!.height)).toBeLessThanOrEqual(2);
  for (const [i, g] of got.entries()) expect(Math.abs(g.y - want[i]!.y), `row ${i + 1} y ${g.y} vs ${want[i]!.y}`).toBeLessThanOrEqual(2);
});

test('ISK-197_C4_party_compare', async ({ page }) => {
  // masks (from the top-left of the aside, measured on the design): friends' face, right tag and HP + status rows
  await openDesign(page);
  const aside = await box(page, ASIDE);
  const masks: { x: number; y: number; w: number; h: number }[] = [];
  const rows: { y: number; height: number }[] = [];
  for (let i = 1; i <= 4; i++) rows.push(await box(page, `${ASIDE} li:nth-child(${i})`));
  const rel = (b: { x: number; y: number; width: number; height: number }) => ({ x: Math.floor(b.x - aside.x) - 1, y: Math.floor(b.y - aside.y) - 1, w: Math.ceil(b.width) + 3, h: Math.ceil(b.height) + 3 });
  for (let i = 2; i <= 4; i++) {
    masks.push(rel(await box(page, `${ASIDE} li:nth-child(${i}) img.av`)));
    masks.push(rel(await box(page, `${ASIDE} li:nth-child(${i}) .help`)));
    const bar = await box(page, `${ASIDE} li:nth-child(${i}) .bar`);
    const li = rows[i - 1]!;
    // the app's friend rows are as tall as ours (the HP + icon room stays empty): the last design row is shorter
    const bottom = li.y + (i === 4 ? rows[0]!.height : li.height);
    masks.push({ x: Math.floor(bar.x - aside.x) - 1, y: Math.floor(bar.y - aside.y) - 1, w: Math.ceil(bar.width) + 3, h: Math.ceil(bottom - bar.y) + 2 });
  }
  const r = await compareRegion({ id: 'ISK-197', name: 'party-1366', design: { ...P1, selector: ASIDE }, app: { ...APP, selector: '[data-design=party]' }, masks });
  expect(Math.abs(r.size.w - 280)).toBeLessThanOrEqual(2);
  expect(Math.abs(r.size.h - 800)).toBeLessThanOrEqual(2);
  expect(r.diffPct).toBeLessThanOrEqual(2);
});
