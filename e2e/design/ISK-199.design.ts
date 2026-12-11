// ISK-199: the action bar (the form under the story of UI-P1) against the app's [data-design=action-bar].
import { expect, test, type Page } from '@playwright/test';
import { box, compareRegion } from './compare.ts';

const viewport = { width: 1366, height: 900 };
const TEXT = 'ข้าจะยืนบังมินไว้ แล้วร่าย Ward of Light';
const FORM = 'main > section > form';
const APP = '[data-design=action-bar]';

// the same words typed in both: the design box holds them already, the app gets them by typing
const typeText = async (page: Page) => {
  const input = page.getByRole('textbox', { name: 'พิมพ์สิ่งที่จะทำ' });
  await input.fill(TEXT);
  await expect(page.getByText('40/200')).toBeVisible();
  await input.blur(); // the design box is not focused
};

test('ISK-199_C5_action_bar_compare', async ({ page }) => {
  // mask (from the top-left of the form, measured on the design): from the right edge of [การกระทำลับ] to the hint text, and the counter digits
  await page.setViewportSize(viewport);
  await page.goto(`file://${process.cwd()}/docs/design/ui-v1/html/UI-P1.html`);
  const form = await box(page, FORM);
  const secret = await box(page, `${FORM} button.sm:nth-of-type(2)`);
  const hint = await box(page, `${FORM} span.help[style*=auto]`);
  const count = await box(page, `${FORM} span.help.num`);
  const masks = [
    { x: Math.floor(secret.x + secret.width - form.x), y: Math.floor(secret.y - form.y) - 1, w: Math.ceil(hint.x - secret.x - secret.width), h: Math.ceil(secret.height) + 6 },
    { x: Math.floor(count.x - form.x) - 1, y: Math.floor(count.y - form.y) - 1, w: Math.ceil(count.width) + 3, h: Math.ceil(count.height) + 3 },
  ];
  const r = await compareRegion({
    id: 'ISK-199',
    name: 'action-bar-1366',
    design: { file: 'UI-P1.html', viewport, selector: FORM },
    app: { scenario: 'design-play', viewport, selector: APP, before: typeText },
    masks,
  });
  expect(Math.abs(r.size.w - 648)).toBeLessThanOrEqual(2);
  expect(Math.abs(r.size.h - 140)).toBeLessThanOrEqual(2);
  expect(r.diffPct).toBeLessThanOrEqual(2);
});

test('ISK-199_C8_height_with_chips', async ({ page }) => {
  await page.setViewportSize(viewport);
  await page.goto('/dev/gallery?screen=play-action&scenario=normal&bare=1');
  await page.getByText('เชื่อมต่อแล้ว').first().waitFor();
  await expect(page.getByText('ง่วงซึมทั้งวัน: ทอยยากขึ้น เหนื่อยขึ้นทุก action')).toBeAttached();
  await expect(page.getByText(/^เปิดเผย/)).toBeAttached();
  const b = await box(page, APP);
  expect(Math.abs(b.height - 140)).toBeLessThanOrEqual(2);
  // the bottom row is one line: every button, the chips and the hint share one centre line
  const tops = await page.locator(`${APP} .chat-tools > *`).evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); return r.top + r.height / 2; }));
  expect(tops.length).toBeGreaterThanOrEqual(5);
  expect(Math.max(...tops) - Math.min(...tops)).toBeLessThanOrEqual(2);
  await page.screenshot({ path: 'docs/evidence/shots/ISK-199/action-bar-normal-1366.png', clip: b });
});
