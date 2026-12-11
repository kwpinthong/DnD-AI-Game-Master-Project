// ISK-200: the right column (the last aside of UI-P1) against the app's [data-design=self-top], [data-design=self-status] and [data-design=skills-content].
import { expect, test, type Page } from '@playwright/test';
import { box, compareRegion } from './compare.ts';

const viewport = { width: 1366, height: 900 };
const ASIDE = 'main > aside:last-of-type';
const TOP = `${ASIDE} > .panel:nth-of-type(1)`;
// the children of the second panel: its heading, the grid and the hint (box() takes one element, so each is listed)
const SKILLS = ['h2', 'div', 'p'].map((t) => `${ASIDE} > .panel:nth-of-type(2) > ${t}`);

const openDesign = async (page: Page) => {
  await page.setViewportSize(viewport);
  await page.goto(`file://${process.cwd()}/docs/design/ui-v1/html/UI-P1.html`);
};

test('ISK-200_C5_self_top_compare', async ({ page }) => {
  // measured on the design: the panel from its top edge to the bottom of the Stamina bar; the mask is the karma line under the name
  await openDesign(page);
  const panel = await box(page, TOP);
  const stamina = await box(page, `${TOP} .bar:nth-of-type(2)`);
  const karma = await box(page, `${TOP} .help`);
  const clip = { x: 0, y: 0, w: Math.round(panel.width), h: Math.ceil(stamina.y + stamina.height - panel.y) };
  const masks = [{ x: Math.floor(karma.x - panel.x) - 1, y: Math.floor(karma.y - panel.y) - 1, w: Math.ceil(karma.width) + 3, h: Math.ceil(karma.height) + 3 }];
  const r = await compareRegion({
    id: 'ISK-200',
    name: 'self-top-1366',
    design: { file: 'UI-P1.html', viewport, selector: TOP, clip },
    app: { scenario: 'design-play', viewport, selector: '[data-design=self-top]', clip },
    masks,
  });
  expect(Math.abs(r.size.w - 300)).toBeLessThanOrEqual(2);
  expect(r.diffPct).toBeLessThanOrEqual(2);
});

test('ISK-200_C6_self_status_compare', async ({ page }) => {
  // the heading "สถานะ" and the first row, down to before the description line; the mask is "· ถึงยามเช้า" (the server sends no time left)
  await openDesign(page);
  const row = await box(page, `${TOP} li`);
  const when = await box(page, `${TOP} li .help`);
  const head = await box(page, `${TOP} h3`);
  const clip = { x: 0, y: 0, w: 262, h: 54 };
  const masks = [{ x: Math.floor(when.x - head.x) - 1, y: Math.floor(when.y - head.y) - 1, w: Math.ceil(when.width) + 3, h: Math.ceil(when.height) + 3 }];
  expect(row.height).toBeGreaterThan(54 - head.height);
  const r = await compareRegion({
    id: 'ISK-200',
    name: 'self-status-1366',
    design: { file: 'UI-P1.html', viewport, selectors: [`${TOP} h3`, `${TOP} li`], clip },
    app: { scenario: 'design-play', viewport, selector: '[data-design=self-status]', clip },
    masks,
  });
  expect(r.diffPct).toBeLessThanOrEqual(2);
});

test('ISK-200_C7_skills_compare', async ({ page }) => {
  await openDesign(page);
  const panel = await box(page, `${ASIDE} > .panel:nth-of-type(2)`);
  const r = await compareRegion({
    id: 'ISK-200',
    name: 'skills-1366',
    design: { file: 'UI-P1.html', viewport, selectors: SKILLS },
    app: { scenario: 'design-play', viewport, selector: '[data-design=skills-content]' },
  });
  expect(Math.abs(r.size.w - (panel.width - 36))).toBeLessThanOrEqual(2);
  expect(r.diffPct).toBeLessThanOrEqual(2);
});
