import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { loadConfig } from '../src/config.ts';

// ISK-107: one Railway service builds web + server and serves the web itself (Q-162).
const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const read = (path: string) => readFileSync(join(repoRoot, path), 'utf8');

describe('ISK-107 single Railway service', () => {
  it('ISK-107_C1_railway.ts builds web and server, no WEB_ORIGIN / BOOTSTRAP_INVITE_CODE / netlify', () => {
    const source = read('.railway/railway.ts');
    const build = source.match(/buildCommand:\s*'([^']*)'/)?.[1] ?? '';
    expect(build).toContain('@isekai/web');
    expect(build).toContain('@isekai/server');
    expect(source).toContain("'apps/web/**'");
    expect(source).toContain("'packages/**'");
    expect(source).toMatch(/CREATE_CODE_HASH:\s*preserve\(\)/);
    expect(source).not.toContain('WEB_ORIGIN');
    expect(source).not.toContain('BOOTSTRAP_INVITE_CODE');
    expect(source.toLowerCase()).not.toContain('netlify');
  });

  it('ISK-107_C2_production listens on 0.0.0.0 and PORT from env', () => {
    const config = loadConfig({ NODE_ENV: 'production', PORT: '8080', DB_PATH: '/data/x.sqlite' });
    expect(config.host).toBe('0.0.0.0');
    expect(config.port).toBe(8080);
  });

  it('ISK-107_C3_no netlify.toml; guide has no Netlify, has domain move + rollback headings', () => {
    expect(existsSync(join(repoRoot, 'netlify.toml'))).toBe(false);
    const guide = read('docs/deploy.md');
    expect(guide).not.toContain('Netlify');
    expect(guide).not.toContain('VITE_API_URL=https');
    expect(guide).toMatch(/^#+ .*isekaiweb-production/m);
    expect(guide).toMatch(/^#+ .*[Rr]ollback/m);
  });

  it('ISK-107_C5_railway.ts and the guide hold no real secret', () => {
    for (const file of ['.railway/railway.ts', 'docs/deploy.md']) {
      expect(read(file), file).not.toMatch(/scrypt\$\d+\$\d+\$\d+\$[A-Za-z0-9+/=]{16,}|sk-ant-[A-Za-z0-9_-]{10,}/);
    }
  });
});
