// ISK-202: the Play room on a phone: UI-M1 (3rd phone) and UI-M2 (skill sheet, status sheet) against the app's [data-design=mobile-play] at 390x844.
import { expect, test, type Page } from '@playwright/test';
import { box, compareRegion, type Rect } from './compare.ts';

const viewport = { width: 390, height: 844 };
const APP = '[data-design=mobile-play]';

/** Same top-left rule as the design: the feed shows its first lines (the app opens it scrolled to the newest). */
const feedToTop = async (page: Page) => {
  await page.evaluate(() => {
    for (const el of document.querySelectorAll('[data-design=mobile-play] *')) if (el.scrollTop > 0) el.scrollTop = 0;
  });
};

// Everything below is in the region's own pixels (the phone of the board, 390x844), measured on the boards.
// 4 corners (the board's phone frame has a 30px radius and a 1px edge; the app has neither)
const FRAME: Rect[] = [
  { x: 0, y: 0, w: 32, h: 32 },
  { x: 358, y: 0, w: 32, h: 32 },
  { x: 0, y: 812, w: 32, h: 32 },
  { x: 358, y: 812, w: 32, h: 32 },
  { x: 0, y: 0, w: 390, h: 1 },
  { x: 0, y: 843, w: 390, h: 1 },
  { x: 0, y: 0, w: 1, h: 844 },
  { x: 389, y: 0, w: 1, h: 844 },
];

const openApp = async (page: Page) => {
  await page.setViewportSize(viewport);
  await page.goto('/dev/gallery?screen=play-action&scenario=design-play&bare=1');
  await page.getByText('เชื่อมต่อแล้ว').first().waitFor();
};

test('ISK-202_C5_sizes_no_overflow', async ({ page }) => {
  await openApp(page);
  const root = await box(page, APP);
  expect(Math.round(root.width)).toBe(390);
  expect(Math.round(root.height)).toBe(844);
  for (const name of ['ประเภท', 'การกระทำลับ', 'ส่ง action']) {
    const b = await page.locator(APP).getByRole('form').getByRole('button', { name }).boundingBox();
    expect(b, name).not.toBeNull();
    expect(b!.height, name).toBeGreaterThanOrEqual(44);
    expect(b!.width, name).toBeGreaterThanOrEqual(44);
  }
  expect(await page.evaluate(() => document.scrollingElement!.scrollWidth)).toBeLessThanOrEqual(390);
  const form = await box(page, `${APP} form`);
  expect(Math.abs(form.height - 70)).toBeLessThanOrEqual(2);
  // the chip row stays one line (UI-M1: 45), with the warning chip and the right text in it
  const row = await box(page, `${APP} [role=group][aria-label="สถานะและคำเตือน"]`);
  expect(Math.abs(row.height - 45)).toBeLessThanOrEqual(2);
});

test('ISK-202_C6_play_compare', async () => {
  const masks: Rect[] = [
    ...FRAME,
    { x: 228, y: 1, w: 161, h: 56 }, // [☰] and the date chip (the chip moves left for it, and has the weather icon)
    { x: 199, y: 57, w: 190, h: 45 }, // from the right edge of 'อวยพร': the warning chip and the right text
    { x: 1, y: 521, w: 388, h: 51 }, // the roll card row
    { x: 1, y: 675, w: 388, h: 29 }, // the status chip row of the feed
    { x: 305, y: 714, w: 53, h: 52 }, // the 6th skill icon (the board has 5)
    { x: 0, y: 773, w: 390, h: 71 }, // the whole box row (the app has [ประเภท] [การกระทำลับ] too)
  ];
  const r = await compareRegion({
    id: 'ISK-202',
    name: 'm1-play-390',
    design: { file: 'UI-M1.html', viewport, selector: '.pcol:nth-child(3) .phone' },
    app: { scenario: 'design-play', viewport, selector: APP, before: feedToTop },
    masks,
  });
  expect(Math.abs(r.size.w - 390)).toBeLessThanOrEqual(2);
  expect(Math.abs(r.size.h - 844)).toBeLessThanOrEqual(2);
  expect(r.diffPct).toBeLessThanOrEqual(2);
});

/** What the sheet takes: everything above its own box is the page behind it, masked. Measured on the app first (the mask must be known before the shot). */
const above = async (page: Page, open: (p: Page) => Promise<void>, sheet: string): Promise<Rect> => {
  await openApp(page);
  await open(page);
  await page.locator(sheet).waitFor();
  await page.waitForTimeout(400); // the slide-in
  const b = await box(page, sheet);
  return { x: 0, y: 0, w: 390, h: Math.floor(b.y) };
};
const openSkills = async (p: Page) => {
  await p.getByRole('group', { name: 'สกิล' }).getByRole('button').first().click();
};
const openFear = async (p: Page) => {
  await p.getByRole('group', { name: 'สถานะและคำเตือน' }).getByRole('button', { name: 'หวาดกลัว' }).click();
};

test('ISK-202_C7_skill_sheet_compare', async ({ page }) => {
  const SHEET = '[data-design=skill-sheet]';
  const mask = await above(page, openSkills, SHEET);
  const r = await compareRegion({
    id: 'ISK-202',
    name: 'm2-skills-390',
    design: { file: 'UI-M2.html', viewport, selector: '.pcol:nth-child(1) .phone' },
    app: {
      scenario: 'design-play',
      viewport,
      selector: APP,
      before: async (p) => {
        await openSkills(p);
        await p.locator(SHEET).waitFor();
      },
    },
    masks: [mask],
  });
  expect(Math.abs(r.size.w - 390)).toBeLessThanOrEqual(2);
  expect(Math.abs(r.size.h - 844)).toBeLessThanOrEqual(2);
  expect(r.diffPct).toBeLessThanOrEqual(2);
});

test('ISK-202_C8_status_sheet_compare', async ({ page }) => {
  const SHEET = '[data-design=status-sheet]';
  const mask = await above(page, openFear, SHEET);
  const r = await compareRegion({
    id: 'ISK-202',
    name: 'm2-status-390',
    design: { file: 'UI-M2.html', viewport, selector: '.pcol:nth-child(2) .phone' },
    app: {
      scenario: 'design-play',
      viewport,
      selector: APP,
      before: async (p) => {
        await openFear(p);
        await p.locator(SHEET).waitFor();
      },
    },
    // + the line 'มาจาก: Venom of Despair' (the app has no source of a status)
    masks: [mask, { x: 17, y: 744, w: 356, h: 21 }],
  });
  expect(Math.abs(r.size.w - 390)).toBeLessThanOrEqual(2);
  expect(Math.abs(r.size.h - 844)).toBeLessThanOrEqual(2);
  expect(r.diffPct).toBeLessThanOrEqual(2);
});
