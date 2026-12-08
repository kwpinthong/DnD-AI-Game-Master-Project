// ISK-166: list the scenario ids the gallery shows for a few screens (vite VITE_MOCK=1 on 5177).
import { spawn } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const vite = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--port', '5177', '--strictPort'], { cwd: join(root, 'apps', 'web'), env: { ...process.env, VITE_MOCK: '1' }, stdio: 'ignore' });
try {
  for (let i = 0; i < 60 && !(await fetch('http://localhost:5177').then((r) => r.ok, () => false)); i++) await new Promise((r) => setTimeout(r, 500));
  const browser = await chromium.launch();
  const page = await browser.newPage();
  for (const screen of ['learning-library', 'vote-review', 'admin-feedback']) {
    await page.goto(`http://localhost:5177/dev/gallery?screen=${screen}`);
    await page.locator('figure.gallery-frame').first().waitFor({ timeout: 15_000 });
    console.log(screen, JSON.stringify(await page.locator('figure.gallery-frame').evaluateAll((els) => els.map((e) => e.getAttribute('aria-label')))));
  }
  await browser.close();
} finally {
  vite.kill();
}
