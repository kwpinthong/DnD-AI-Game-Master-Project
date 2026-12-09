// ISK-164: pnpm shots -- --screen <ScreenId> --scenario <id>
// Boots vite with VITE_MOCK=1 (no server), opens /dev/gallery?screen=&scenario= in headless chromium at
// 390 and 1366 px wide and writes docs/evidence/shots/<screen>-<scenario>-<mobile|desktop>.png (viewport size).
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2).filter((a) => a !== '--');
const opt = (name) => args[args.indexOf(`--${name}`) + 1];
const screen = args.includes('--screen') ? opt('screen') : undefined;
const scenario = args.includes('--scenario') ? opt('scenario') : undefined;
if (!screen || !scenario) {
  console.error('usage: pnpm shots -- --screen <ScreenId> --scenario <id> [--out <dir>] [--click <button name>]');
  process.exit(2);
}

const PORT = 5175;
const sizes = [
  ['mobile', { width: 390, height: 844 }],
  ['desktop', { width: 1366, height: 768 }],
];
// ISK-166: --out <dir> (relative to the repo root) keeps one task's shots together; --click <button name> presses that
// button first (a set of the game-data editor opens on a click) and waits for the page to settle.
const outDir = args.includes('--out') ? join(root, opt('out')) : join(root, 'docs', 'evidence', 'shots');
const click = args.includes('--click') ? opt('click') : undefined;
mkdirSync(outDir, { recursive: true });

const vite = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--port', String(PORT), '--strictPort'], {
  cwd: join(root, 'apps', 'web'),
  env: { ...process.env, VITE_MOCK: '1' },
  stdio: 'ignore',
});
let code = 0;
try {
  const base = `http://localhost:${PORT}`;
  let up = false;
  for (let i = 0; i < 60 && !up; i++) {
    up = await fetch(base).then((r) => r.ok, () => false);
    if (!up) await new Promise((r) => setTimeout(r, 500));
  }
  if (!up) throw new Error(`vite did not listen on ${PORT}`);
  const browser = await chromium.launch();
  try {
    for (const [name, viewport] of sizes) {
      const page = await browser.newPage({ viewport });
      await page.goto(`${base}/dev/gallery?screen=${encodeURIComponent(screen)}&scenario=${encodeURIComponent(scenario)}`);
      // A wrong screen / scenario id renders no frame: fail instead of saving an empty page.
      await page.locator('figure.gallery-frame').first().waitFor({ timeout: 15_000 });
      await page.waitForLoadState('networkidle');
      if (click) {
        await page.getByRole('button', { name: new RegExp(`^${click}\\b`) }).first().click();
        await page.waitForLoadState('networkidle');
        await page.waitForTimeout(800); // the mock answers after a tick; let the page replace its "loading" text
      }
      const file = join(outDir, `${screen}-${scenario}-${name}.png`);
      await page.screenshot({ path: file, fullPage: args.includes('--full') });
      console.log(`${viewport.width}x${viewport.height} ${file}`);
      await page.close();
    }
  } finally {
    await browser.close();
  }
} catch (e) {
  console.error(String(e));
  code = 1;
} finally {
  vite.kill();
}
process.exit(code);
