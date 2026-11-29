import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { loadConfig } from '../src/config.ts';
import { startServer, type RunningServer } from '../src/server.ts';
import { makeTempDir } from './helpers.ts';
import { openRoom } from './room-client.ts';

// ISK-106: one server serves web + API + socket on one origin, with no WEB_ORIGIN in production.
describe('ISK-106 production without WEB_ORIGIN', () => {
  let server: RunningServer | undefined;
  let cleanup = () => {};

  afterEach(async () => {
    await server?.close();
    server = undefined;
    cleanup();
  });

  async function start(extra: Record<string, string> = {}) {
    const tmp = makeTempDir();
    cleanup = tmp.cleanup;
    server = await startServer(
      loadConfig({
        NODE_ENV: 'production',
        DB_PATH: join(tmp.dir, 'isekai.sqlite'),
        HOST: '127.0.0.1',
        PORT: '0',
        BACKUP_INTERVAL_HOURS: '0',
        LEARNING_AUTO_EXTRACT_HOURS: '0',
        ...extra,
      }),
    );
    return server;
  }

  it('ISK-106_C1_config_no_web_origin', () => {
    const config = loadConfig({ NODE_ENV: 'production', DB_PATH: '/data/isekai.sqlite' });
    expect(config.webOrigins).toEqual([]);
  });

  it('ISK-106_C2_config_missing_db_path', () => {
    let message = '';
    try {
      loadConfig({ NODE_ENV: 'production' });
    } catch (e) {
      message = (e as Error).message;
    }
    expect(message).toMatch(/DB_PATH/);
    expect(message).not.toMatch(/WEB_ORIGIN/);
  });

  it('ISK-106_C3_socket_same_origin', async () => {
    const s = await start();
    const port = new URL(s.url).port;

    const same = await openRoom(s, { token: 'not-a-token', headers: { origin: s.url } });
    expect((await same.waitFor((m) => m.type === 'error'))).toMatchObject({ code: 'unauthorized' });
    await same.close();

    const https = await openRoom(s, { token: 'not-a-token', headers: { origin: `https://127.0.0.1:${port}` } });
    expect((await https.waitFor((m) => m.type === 'error'))).toMatchObject({ code: 'unauthorized' });
    await https.close();

    await expect(openRoom(s, { token: 'not-a-token', headers: { origin: 'http://127.0.0.1:1' } })).rejects.toThrow();
    await expect(openRoom(s, { token: 'not-a-token', headers: { origin: 'https://evil.example' } })).rejects.toThrow();
  });

  it('ISK-106_C4_cors_only_web_origin', async () => {
    const s = await start({ WEB_ORIGIN: 'http://localhost:5173' });

    const ok = await fetch(`${s.url}/health`, { headers: { Origin: 'http://localhost:5173' } });
    expect(ok.headers.get('access-control-allow-origin')).toBe('http://localhost:5173');

    const bad = await fetch(`${s.url}/health`, { headers: { Origin: 'https://evil.example' } });
    expect(bad.headers.get('access-control-allow-origin')).toBeNull();
  });

  it('ISK-106_C6_login_same_origin', async () => {
    const s = await start();
    const post = (headers: Record<string, string>) =>
      fetch(`${s.url}/api/join`, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: '{}' });

    const without = await post({});
    const withOrigin = await post({ Origin: s.url });
    expect(withOrigin.status).toBe(without.status);
    expect(withOrigin.headers.get('access-control-allow-origin')).toBeNull();

    const health = await fetch(`${s.url}/health`, { headers: { Origin: 'http://localhost:5173' } });
    expect(health.headers.get('access-control-allow-origin')).toBeNull();
  });
});
