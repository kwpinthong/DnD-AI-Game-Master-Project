import { defineConfig } from '@playwright/test';
import { DESIGN_PORT } from './compare.ts';

// ISK-195: `pnpm design -- e2e/design/<ID>*.design.ts`. Only vite with VITE_MOCK=1 (no server, no DB): the app side of a
// [design] comparison is /dev/gallery?...&bare=1 on the mock layer, the design side is a file:// page of docs/design.
export default defineConfig({
  testDir: '.',
  testMatch: '*.design.ts',
  outputDir: '../../test-results/design',
  reporter: [['list']],
  timeout: 90_000,
  workers: 1,
  use: { baseURL: `http://localhost:${DESIGN_PORT}`, headless: true },
  webServer: {
    command: `pnpm --filter @isekai/web exec vite --port ${DESIGN_PORT} --strictPort`,
    url: `http://localhost:${DESIGN_PORT}`,
    reuseExistingServer: false,
    timeout: 60_000,
    env: { VITE_MOCK: '1' },
  },
});
