// ISK-166 C7/C8: render each gallery page (vite VITE_MOCK=1), wait for the real content, save page.content() to a
// temp file and run `impeccable detect` on that file (the detector cannot wait for React). Also prints the
// style-review document.scrollHeight at 1366 (all cards folded).
// usage: node scripts/isk166-audit.mjs <path to impeccable launcher>
import { execFileSync, spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const launcher = process.argv[2];
const PORT = 5176;
const SELECTOR = '.rtable, .rtable-card, section.panel.framed';
// [screen, scenario, button to press first]
const PAGES = [
  ['ai-usage', 'admin-login'], ['ai-usage', 'admin-login-error'], ['ai-usage', 'admin-usage'], ['ai-usage', 'admin-usage-mobile'],
  ['game-data', 'game-data-ability', 'Ability'], ['game-data', 'game-data-status', 'Status'], ['game-data', 'game-data-npc', 'NPC'],
  ['admin-games', 'admin-games'], ['admin-games', 'admin-games-closing'], ['admin-games', 'admin-games-members'],
  ['learning-library', 'normal'], ['learning-library', 'npc-library'], ['vote-review', 'normal'], ['vote-review', 'style-review'],
  ['admin-feedback', 'normal'],
];
const dir = join(tmpdir(), 'isk166-audit');
mkdirSync(dir, { recursive: true });
const vite = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--port', String(PORT), '--strictPort'], {
  cwd: join(root, 'apps', 'web'),
  env: { ...process.env, VITE_MOCK: '1' },
  stdio: 'ignore',
});
try {
  const base = `http://localhost:${PORT}`;
  let up = false;
  for (let i = 0; i < 60 && !up; i++) {
    up = await fetch(base).then((r) => r.ok, () => false);
    if (!up) await new Promise((r) => setTimeout(r, 500));
  }
  if (!up) throw new Error('vite did not start');
  const browser = await chromium.launch();
  for (const [screen, scenario, press] of PAGES) {
    for (const [label, width, height] of [['390', 390, 844], ['1366', 1366, 768]]) {
      const page = await browser.newPage({ viewport: { width, height } });
      await page.goto(`${base}/dev/gallery?screen=${screen}&scenario=${scenario}`);
      await page.locator('figure.gallery-frame').first().waitFor({ timeout: 15_000 });
      if (press) await page.getByRole('button', { name: new RegExp(`^${press}\\b`) }).first().click();
      await page.waitForLoadState('networkidle');
      // Pages without a table / framed panel (login, usage) wait for their frame content instead.
      await page.locator(`${SELECTOR}, figure.gallery-frame *`).first().waitFor({ timeout: 15_000 });
      await page.waitForTimeout(600);
      if (scenario === 'style-review' && label === '1366') console.log(`style-review scrollHeight@1366 = ${await page.evaluate(() => document.documentElement.scrollHeight)}`);
      const file = join(dir, `${screen}-${scenario}-${label}.html`);
      // Only the rendered frame + the page's own <style> tags: the gallery chrome around it would be scanned too.
      const html = await page.evaluate(() => {
        const css = [...document.querySelectorAll('style')].map((s) => s.outerHTML).join('\n');
        return `<!doctype html><html lang="th"><head><meta charset="utf-8">${css}</head><body>${document.querySelector('.gallery-frame__screen').outerHTML}</body></html>`;
      });
      writeFileSync(file, html);
      let out = '';
      try {
        out = execFileSync('sh', [launcher, 'detect', '--json', '--viewport', `${width}x${height}`, file], { encoding: 'utf8' });
      } catch (e) {
        out = String(e.stdout ?? e.message);
      }
      let found = [];
      try { found = JSON.parse(out); } catch { found = [{ rule: 'unparsed', out: out.slice(0, 200) }]; }
      const list = Array.isArray(found) ? found : found.findings ?? [];
      const summary = {};
      for (const f of list) summary[f.antipattern ?? f.rule ?? f.id ?? '?'] = (summary[f.antipattern ?? f.rule ?? f.id ?? '?'] ?? 0) + 1;
      console.log(`${screen}/${scenario}@${label}: ${list.length} ${JSON.stringify(summary)}`);
      await page.close();
    }
  }
  await browser.close();
} finally {
  vite.kill();
}
