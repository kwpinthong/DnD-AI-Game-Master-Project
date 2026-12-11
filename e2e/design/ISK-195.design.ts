// ISK-195: the design comparer (compare.ts) and the gallery's bare mode.
import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { box, compareRegion, evidenceDir } from './compare.ts';

const P1 = { file: 'UI-P1.html' };
const json = (name: string) => JSON.parse(readFileSync(`${evidenceDir('ISK-195')}/${name}-compare.json`, 'utf8')) as { diffPct: number; size: { w: number; h: number } };
const png = (name: string) => readFileSync(`${evidenceDir('ISK-195')}/${name}-compare.png`);

test('ISK-195_C3_bare_gallery', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 900 });
  await page.goto('/dev/gallery?screen=play-action&scenario=design-play&bare=1');
  await page.locator('[data-design=screen]').waitFor();
  await expect(page.getByText('เชื่อมต่อแล้ว').first()).toBeVisible();
  expect(await page.getByText('แกลเลอรีหน้าจอ').count()).toBe(0);
  expect(await page.getByText('เปิดเดี่ยว').count()).toBe(0);
  const b = await box(page, '[data-design=screen]');
  expect({ x: b.x, y: b.y, width: b.width }).toEqual({ x: 0, y: 0, width: 1366 });
});

test('ISK-195_C4_self_compare', async () => {
  const r = await compareRegion({ id: 'ISK-195', name: 'self', design: { ...P1, selector: 'header.top', viewport: { width: 1366, height: 900 } }, app: { ...P1, selector: 'header.top', viewport: { width: 1366, height: 900 } } });
  expect(r.diffPct).toBe(0);
  expect(png('self').readUInt32BE(16)).toBe(4098);
});

test('ISK-195_C5_size_mismatch_and_masks', async () => {
  const vp = { width: 1366, height: 900 };
  await expect(
    compareRegion({ id: 'ISK-195', name: 'size', design: { ...P1, selector: 'header.top', viewport: vp }, app: { file: 'UI-P2.html', selector: '[role=dialog]', viewport: vp } }),
  ).rejects.toThrow('ขนาดไม่ตรง');
  const main = { selector: 'main', viewport: vp };
  const masked = await compareRegion({ id: 'ISK-195', name: 'masked', design: { ...P1, ...main }, app: { file: 'UI-P2.html', ...main }, masks: [{ x: 330, y: 22, w: 560, h: 664 }] });
  expect(masked.diffPct).toBeLessThanOrEqual(2);
  await expect(compareRegion({ id: 'ISK-195', name: 'unmasked', design: { ...P1, ...main }, app: { file: 'UI-P2.html', ...main } })).rejects.toThrow(/diffPct/);
  expect(json('unmasked').diffPct).toBeGreaterThan(2);
});

test('ISK-195_C6_selectors_union', async () => {
  const side = { ...P1, selectors: ['main > aside:first-of-type', 'main > section'], viewport: { width: 1366, height: 900 } };
  const r = await compareRegion({ id: 'ISK-195', name: 'union', design: side, app: side });
  expect(r.diffPct).toBe(0);
  expect(Math.abs(r.size.w - 1000)).toBeLessThanOrEqual(2);
  expect(Math.abs(r.size.h - 800)).toBeLessThanOrEqual(2);
});

test('ISK-195_C8_region_outside_viewport', async () => {
  const side = { file: 'UI-M1.html', selector: '.pcol:nth-child(3) .phone', viewport: { width: 390, height: 844 } };
  const r = await compareRegion({ id: 'ISK-195', name: 'phone', design: side, app: side });
  expect(r.size).toEqual({ w: 390, h: 844 });
  expect(r.diffPct).toBe(0);
});
