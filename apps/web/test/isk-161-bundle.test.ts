// @vitest-environment node
// ISK-161 C5: the production bundle never names the secret place (it reaches a player only from the server).
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const SECRETS = ['astral-rift', 'astral-drifter', 'มิติพิศวง'];

function filesUnder(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? filesUnder(join(dir, e.name)) : [join(dir, e.name)]));
}

describe('ISK-161 bundle', () => {
  it('ISK-161_C5_bundle_has_no_secret_place', { timeout: 300_000 }, () => {
    const out = mkdtempSync(join(tmpdir(), 'isk161-dist-'));
    try {
      execFileSync(process.execPath, [join(root, 'node_modules', 'vite', 'bin', 'vite.js'), 'build', '--outDir', out, '--emptyOutDir', '--logLevel', 'error'], { cwd: root, stdio: 'pipe' });
      const files = filesUnder(out);
      expect(files.length).toBeGreaterThan(0);
      const leaks = files.flatMap((f) => {
        const text = readFileSync(f).toString('utf8');
        return SECRETS.filter((s) => text.includes(s)).map((s) => `${f}: ${s}`);
      });
      expect(leaks).toEqual([]);
    } finally {
      rmSync(out, { recursive: true, force: true });
    }
  });
});
