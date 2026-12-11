import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium, type Page } from '@playwright/test';
import pixelmatch from 'pixelmatch';
import { PNG } from 'pngjs';

/**
 * ISK-195: compares one region of a design board (docs/design/ui-v1/html/*.html, opened with file://) with the same
 * region of the app (/dev/gallery?screen=play-action&scenario=<id>&bare=1 on the mock layer, or another html file).
 * Writes docs/evidence/shots/<id>/<name>-compare.png (design | app | diff, masks grey) and <name>-compare.json, and
 * throws when the sizes differ by more than 2 px or more than 2 % of the region's pixels differ outside the masks.
 */
export const DESIGN_PORT = 5175;
export const DESIGN_BASE = `http://localhost:${DESIGN_PORT}`;
export const MAX_SIZE_DIFF = 2;
export const MAX_DIFF_PCT = 2;

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const DESIGN_HTML = join(ROOT, 'docs', 'design', 'ui-v1', 'html');

export interface Viewport {
  width: number;
  height: number;
}
/** Relative to the region's top-left corner. */
export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}
interface SideBase {
  viewport: Viewport;
  /** One element, or (selectors) the bounding box that holds all of them. */
  selector?: string;
  selectors?: string[];
  /** Cut only this part of the region. */
  clip?: Rect;
  /** Runs before the shot (click, type, hover, scroll). */
  before?: (page: Page) => Promise<void>;
}
export type Side = SideBase & ({ file: string; scenario?: never } | { scenario: string; file?: never });
export interface CompareInput {
  id: string;
  name: string;
  design: Side;
  app: Side;
  masks?: Rect[];
}
export interface CompareResult {
  diffPct: number;
  size: { w: number; h: number };
}

export const evidenceDir = (id: string): string => join(ROOT, 'docs', 'evidence', 'shots', id);

/** The element's bounding box in viewport coordinates (null when it is not on the page). */
export async function box(page: Page, selector: string) {
  const b = await page.locator(selector).first().boundingBox();
  if (!b) throw new Error(`ไม่พบ element: ${selector}`);
  return b;
}

const url = (side: Side): string =>
  side.file !== undefined
    ? pathToFileURL(isAbsolute(side.file) ? side.file : join(DESIGN_HTML, side.file)).href
    : `${DESIGN_BASE}/dev/gallery?screen=play-action&scenario=${encodeURIComponent(side.scenario!)}&bare=1`;

/** Opens one side, and returns its PNG with the region's size. */
async function shoot(side: Side): Promise<PNG> {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: side.viewport });
    await page.goto(url(side));
    if (side.scenario !== undefined) {
      await page.locator('[data-design=screen]').waitFor();
      await page.getByText('เชื่อมต่อแล้ว').first().waitFor();
    }
    await page.evaluate(async () => {
      await document.fonts.ready;
      await Promise.all([...document.images].map((i) => (i.complete ? undefined : new Promise((ok) => { i.onload = i.onerror = ok; }))));
    });
    await side.before?.(page);
    await page.waitForTimeout(300);
    const selectors = side.selectors ?? (side.selector ? [side.selector] : []);
    if (selectors.length === 0) throw new Error('ต้องมี selector หรือ selectors');
    // viewport boxes + the scroll offset = document coordinates, so a region below / right of the viewport works too
    const boxes = [];
    for (const s of selectors) boxes.push(await box(page, s));
    const scroll = await page.evaluate(() => ({ x: window.scrollX, y: window.scrollY }));
    const x0 = Math.min(...boxes.map((b) => b.x)) + scroll.x;
    const y0 = Math.min(...boxes.map((b) => b.y)) + scroll.y;
    const x1 = Math.max(...boxes.map((b) => b.x + b.width)) + scroll.x;
    const y1 = Math.max(...boxes.map((b) => b.y + b.height)) + scroll.y;
    const c = side.clip;
    const clip = c ? { x: x0 + c.x, y: y0 + c.y, width: c.w, height: c.h } : { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
    const buf = await page.screenshot({ fullPage: true, clip, animations: 'disabled', caret: 'hide' });
    return PNG.sync.read(buf);
  } finally {
    await browser.close();
  }
}

const GREY = [128, 128, 128, 255] as const;
function paint(img: PNG, r: Rect, rgba: readonly number[]) {
  for (let y = Math.max(0, r.y); y < Math.min(img.height, r.y + r.h); y++) {
    for (let x = Math.max(0, r.x); x < Math.min(img.width, r.x + r.w); x++) {
      const i = (y * img.width + x) * 4;
      for (let k = 0; k < 4; k++) img.data[i + k] = rgba[k]!;
    }
  }
}
function crop(img: PNG, w: number, h: number): PNG {
  const out = new PNG({ width: w, height: h });
  PNG.bitblt(img, out, 0, 0, w, h, 0, 0);
  return out;
}

export async function compareRegion({ id, name, design, app, masks = [] }: CompareInput): Promise<CompareResult> {
  const d = await shoot(design);
  const a = await shoot(app);
  const dir = evidenceDir(id);
  mkdirSync(dir, { recursive: true });
  const sizeOk = Math.abs(d.width - a.width) <= MAX_SIZE_DIFF && Math.abs(d.height - a.height) <= MAX_SIZE_DIFF;
  // compare over the part both have; a 1-2 px difference in size is allowed
  const w = Math.min(d.width, a.width);
  const h = Math.min(d.height, a.height);
  const dc = crop(d, w, h);
  const ac = crop(a, w, h);
  for (const m of masks) {
    paint(dc, m, GREY);
    paint(ac, m, GREY);
  }
  const diff = new PNG({ width: w, height: h });
  const count = sizeOk ? pixelmatch(dc.data, ac.data, diff.data, w, h, { threshold: 0.1 }) : 0;
  for (const m of masks) paint(diff, m, GREY);
  const diffPct = sizeOk ? Math.round((count / (w * h)) * 10_000) / 100 : 100;

  // design | app | diff, side by side, each panel as wide as the region (the original shots, masks not painted on them)
  const out = new PNG({ width: w * 3, height: Math.max(d.height, a.height) });
  PNG.bitblt(d, out, 0, 0, d.width, d.height, 0, 0);
  PNG.bitblt(a, out, 0, 0, a.width, a.height, w, 0);
  PNG.bitblt(diff, out, 0, 0, w, h, w * 2, 0);
  writeFileSync(join(dir, `${name}-compare.png`), PNG.sync.write(out));
  const result: CompareResult = { diffPct, size: { w: d.width, h: d.height } };
  writeFileSync(join(dir, `${name}-compare.json`), `${JSON.stringify({ ...result, appSize: { w: a.width, h: a.height }, masks }, null, 2)}\n`);

  if (!sizeOk) throw new Error(`ขนาดไม่ตรง: design ${d.width}x${d.height} app ${a.width}x${a.height}`);
  if (diffPct > MAX_DIFF_PCT) throw new Error(`diffPct ${diffPct} > ${MAX_DIFF_PCT} (${name}, ดู ${dir}/${name}-compare.png)`);
  return result;
}
