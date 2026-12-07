import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { loadAiConfig } from '../src/ai/config.ts';
import { hashPin } from '../src/auth/pin.ts';
import { backupDatabase } from '../src/backup/backup.ts';
import { migrationsFolder } from '../src/db/client.ts';
import { startServer, type RunningServer } from '../src/server.ts';
import { makeTempDir } from './helpers.ts';
import { CLOCK, CREATE_CODE } from './visibility-fixture.ts';

// ISK-120: the server owner uploads a PNG / WebP (≤ 200 KB) kept in the DB (so in the backup); anyone reads it back.

const ADMIN_CODE = 'รูป-เจ้าของ-2026';
const PNG_1X1 = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
const TOO_BIG = 'รูปใหญ่เกิน 200 KB';
const UNSUPPORTED = { code: 'unsupported_image', message: 'รับเฉพาะ PNG หรือ WebP' };
const sha256 = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex');

/** A WebP header (RIFF <size> WEBP) then zeros, `size` bytes in all. */
function webp(size: number): Buffer {
  const b = Buffer.alloc(size);
  b.write('RIFF', 0, 'ascii');
  b.writeUInt32LE(size - 8, 4);
  b.write('WEBP', 8, 'ascii');
  return b;
}

describe('ISK-120 uploaded images', { timeout: 60_000 }, () => {
  let dir = '';
  let cleanup = () => {};
  let server: RunningServer | undefined;

  beforeEach(async () => {
    ({ dir, cleanup } = makeTempDir());
    await boot();
  });
  afterEach(async () => {
    await server?.close();
    server = undefined;
    cleanup();
  });

  async function boot() {
    server = await startServer(
      { host: '127.0.0.1', port: 0, dbPath: `${dir}/isekai.sqlite`, createCodeHash: await hashPin(CREATE_CODE), adminCodeHash: await hashPin(ADMIN_CODE) },
      { now: () => CLOCK, ai: loadAiConfig({ AI_PROVIDER: 'mock' }), aiLog: () => {} },
    );
  }
  async function adminToken(): Promise<string> {
    const res = await server!.app.inject({ method: 'POST', url: '/api/admin/session', payload: { code: ADMIN_CODE } });
    expect(res.statusCode, res.body).toBe(200);
    return res.json<{ token: string }>().token;
  }
  async function playerToken(): Promise<string> {
    const res = await server!.app.inject({
      method: 'POST',
      url: '/api/games',
      payload: { createCode: CREATE_CODE, gameName: 'รูป', mode: 'online', humanGm: false, name: 'นก', pin: '1234' },
    });
    expect(res.statusCode, res.body).toBe(200);
    return res.json<{ token: string }>().token;
  }
  const upload = (payload: Buffer, contentType: string, token?: string) =>
    server!.app.inject({
      method: 'POST',
      url: '/api/admin/images',
      payload,
      headers: { 'content-type': contentType, ...(token ? { authorization: `Bearer ${token}` } : {}) },
    });
  const image = (id: string) => server!.app.inject({ method: 'GET', url: `/api/images/${id}` });
  const rows = () => (server!.db.prepare('select count(*) as n from image_asset').get() as { n: number }).n;

  it('ISK-120_C1_png_roundtrip', async () => {
    const token = await adminToken();
    const res = await upload(PNG_1X1, 'image/png', token);
    expect(res.statusCode, res.body).toBe(201);
    expect(res.json()).toEqual({ id: sha256(PNG_1X1) });
    const got = await image(sha256(PNG_1X1));
    expect(got.statusCode).toBe(200);
    expect(got.headers['content-type']).toBe('image/png');
    expect(got.rawPayload.equals(PNG_1X1)).toBe(true);
    expect(String(got.headers['cache-control'])).toContain('immutable');
    expect(got.headers['x-content-type-options']).toBe('nosniff');
  });

  it('ISK-120_C2_size_limits', async () => {
    const token = await adminToken();
    const atLimit = webp(204_800);
    const ok = await upload(atLimit, 'image/webp', token);
    expect(ok.statusCode, ok.body).toBe(201);
    expect(ok.json()).toEqual({ id: sha256(atLimit) });
    const before = rows();
    const over = await upload(webp(204_801), 'image/webp', token);
    expect(over.statusCode).toBe(413);
    expect(over.json()).toMatchObject({ message: TOO_BIG });
    expect(rows()).toBe(before);
    const huge = await upload(webp(2 * 1024 * 1024), 'image/webp', token);
    expect(huge.statusCode).toBe(413);
    expect(huge.json()).toMatchObject({ message: TOO_BIG });
    expect(rows()).toBe(before);
    const empty = await upload(Buffer.alloc(0), 'image/png', token);
    expect(empty.statusCode).toBe(415);
    expect(rows()).toBe(before);
  });

  it('ISK-120_C3_wrong_type', async () => {
    const token = await adminToken();
    const jpeg = await upload(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46]), 'image/png', token);
    expect(jpeg.statusCode).toBe(415);
    expect(jpeg.json()).toEqual(UNSUPPORTED);
    const svg = await upload(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'), 'image/svg+xml', token);
    expect(svg.statusCode).toBe(415);
    expect(svg.json()).toEqual(UNSUPPORTED);
    expect(rows()).toBe(0);
  });

  it('ISK-120_C4_admin_only', async () => {
    const none = await upload(PNG_1X1, 'image/png');
    expect(none.statusCode).toBe(403);
    const player = await upload(PNG_1X1, 'image/png', await playerToken());
    expect(player.statusCode).toBe(403);
    expect(rows()).toBe(0);
    expect((await upload(PNG_1X1, 'image/png', await adminToken())).statusCode).toBe(201);
    const got = await image(sha256(PNG_1X1));
    expect(got.statusCode).toBe(200);
    expect(got.rawPayload.equals(PNG_1X1)).toBe(true);
  });

  it('ISK-120_C5_same_file_one_row', async () => {
    const token = await adminToken();
    const first = await upload(PNG_1X1, 'image/png', token);
    const second = await upload(PNG_1X1, 'application/octet-stream', token);
    expect(first.statusCode).toBe(201);
    expect(second.statusCode).toBe(201);
    expect(second.json()).toEqual(first.json());
    expect(rows()).toBe(1);
    expect((await image('0'.repeat(64))).statusCode).toBe(404);
    expect((await image('abc')).statusCode).toBe(404);
  });

  it('ISK-120_C6_save_checks_upload_id', async () => {
    const token = await adminToken();
    const auth = { authorization: `Bearer ${token}` };
    const read = async () => (await server!.app.inject({ method: 'GET', url: '/api/admin/game-data/Ability', headers: auth })).json<{ value: Record<string, unknown>[] }>().value;
    const save = (value: unknown) => server!.app.inject({ method: 'PUT', url: '/api/admin/game-data/Ability', headers: auth, payload: { value } });
    const before = await read();
    expect(before.length).toBeGreaterThan(0);
    const withIcon = (id: string) => before.map((r, i) => (i === 0 ? { ...r, icon: { kind: 'upload', id } } : r));

    const missing = await save(withIcon('0'.repeat(64)));
    expect(missing.statusCode, missing.body).toBe(400);
    expect(missing.json()).toMatchObject({ code: 'invalid_input' });
    expect(Object.keys(missing.json<{ fields: Record<string, string> }>().fields)).toContain('[0].icon');
    expect(await read()).toEqual(before);

    const id = sha256(PNG_1X1);
    expect((await upload(PNG_1X1, 'image/png', token)).statusCode).toBe(201);
    const ok = await save(withIcon(id));
    expect(ok.statusCode, ok.body).toBe(200);
    expect((await read())[0]).toMatchObject({ icon: { kind: 'upload', id } });
  });

  it('ISK-120_C7_backup_and_migration', async () => {
    const token = await adminToken();
    expect((await upload(PNG_1X1, 'image/png', token)).statusCode).toBe(201);
    const backup = await backupDatabase(server!.db, join(dir, 'backups'), CLOCK);
    const copy = new Database(backup.path, { readonly: true });
    const row = copy.prepare('select id, mime, bytes, size from image_asset').all() as { id: string; mime: string; bytes: Buffer; size: number }[];
    copy.close();
    expect(row).toHaveLength(1);
    expect(row[0]).toMatchObject({ id: sha256(PNG_1X1), mime: 'image/png', size: PNG_1X1.length });
    expect(Buffer.from(row[0]!.bytes).equals(PNG_1X1)).toBe(true);

    // An old DB with data: back to before this migration, then migrate again.
    await playerToken();
    await server!.close();
    server = undefined;
    const journal = JSON.parse(readFileSync(join(migrationsFolder, 'meta', '_journal.json'), 'utf8')) as { entries: { tag: string; when: number }[] };
    const when = journal.entries.find((e) => e.tag.endsWith('_image_asset'))!.when;
    const sqlite = new Database(`${dir}/isekai.sqlite`);
    sqlite.exec('drop table image_asset');
    // Drizzle only runs migrations newer than the last applied one, so the later ones (ISK-153's known places) go too.
    sqlite.exec('drop table known_place');
    const undone = journal.entries.filter((e) => e.when >= when).length;
    expect(sqlite.prepare('delete from __drizzle_migrations where created_at >= ?').run(when).changes).toBe(undone);
    const tables = (sqlite.prepare("select name from sqlite_master where type = 'table' and name not like 'sqlite_%'").all() as { name: string }[]).map((t) => t.name);
    const counts = () => Object.fromEntries(tables.map((t) => [t, (sqlite.prepare(`select count(*) as n from "${t}"`).get() as { n: number }).n]));
    const old = counts();
    expect(old['game']).toBeGreaterThan(0);
    migrate(drizzle(sqlite), { migrationsFolder });
    expect(counts()).toEqual({ ...old, __drizzle_migrations: old['__drizzle_migrations']! + undone });
    expect((sqlite.prepare('select count(*) as n from image_asset').get() as { n: number }).n).toBe(0);
    sqlite.close();
  });
});
