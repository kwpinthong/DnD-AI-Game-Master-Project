// ISK-198: the middle column (UI-P1 `main > section`) against the app's [data-design=feed].
import { expect, test } from '@playwright/test';
import { box, compareRegion } from './compare.ts';

const viewport = { width: 1366, height: 900 };
const SECTION = 'main > section';
const APP = '[data-design=feed]';

test('ISK-198_C7_feed_compare', async ({ page }) => {
  // masks (from the top-left of the section, measured on the design): the turn bar except "ตา 2/2", the roll row, the status chip row, the form
  await page.setViewportSize(viewport);
  await page.goto(`file://${process.cwd()}/docs/design/ui-v1/html/UI-P1.html`);
  const section = await box(page, SECTION);
  const rel = (b: { x: number; y: number; width: number; height: number }) => ({ x: Math.floor(b.x - section.x) - 1, y: Math.floor(b.y - section.y) - 1, w: Math.ceil(b.width) + 3, h: Math.ceil(b.height) + 3 });
  const bar = await box(page, `${SECTION} .turn`);
  const turn = await box(page, `${SECTION} .turn strong`);
  const roll = await page.locator(`${SECTION} div[style*="align-self:center"]`).first().boundingBox();
  const status = await page.locator(`${SECTION} div[style*="align-self:center"]`).nth(1).boundingBox();
  const form = await box(page, `${SECTION} > form`);
  if (!roll || !status) throw new Error('ไม่พบแถวการ์ดทอย / chip สถานะ');
  const masks = [
    // the bar: everything right of "ตา 2/2" (chips + the right text) 
    { x: Math.floor(turn.x + turn.width - section.x) + 1, y: Math.floor(bar.y - section.y), w: Math.ceil(bar.x + bar.width - turn.x - turn.width), h: Math.ceil(bar.height) },
    rel(roll),
    rel(status),
    rel(form),
  ];
  await page.locator(SECTION).screenshot({ path: 'docs/evidence/shots/ISK-198/design-UI-P1-1366.png' });
  const r = await compareRegion({
    id: 'ISK-198',
    name: 'feed-1366',
    design: { file: 'UI-P1.html', viewport, selector: SECTION },
    app: { scenario: 'design-play', viewport, selector: APP, before: async (p) => { await p.locator('.chat-scroll').evaluate((el) => { el.scrollTop = 0; }); } },
    masks,
  });
  expect(Math.abs(r.size.w - 702)).toBeLessThanOrEqual(2);
  expect(Math.abs(r.size.h - 800)).toBeLessThanOrEqual(2);
  expect(r.diffPct).toBeLessThanOrEqual(2);
});
