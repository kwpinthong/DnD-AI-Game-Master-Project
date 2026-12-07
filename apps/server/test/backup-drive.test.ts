import { existsSync, writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { join } from 'node:path';
import type { AddressInfo } from 'node:net';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { backupDatabase, integrityProblems, restoreBackup, tableCounts } from '../src/backup/backup.ts';
import { createDriveClient, syncBackupsToDrive, type DriveConfig } from '../src/backup/drive.ts';
import { startBackupSchedule } from '../src/backup/schedule.ts';
import { loadConfig } from '../src/config.ts';
import { openDatabase } from '../src/db/client.ts';
import { makeTempDir } from './helpers.ts';

/** ISK-108: backups go to Google Drive (fake Drive over HTTP; credentials are fake). */

interface Stored { id: string; name: string; data: Buffer }


class FakeDrive {
  files: Stored[] = [];
  uploads: string[] = [];
  sessions: string[] = [];
  /** Statuses to answer the next upload requests with (shifted one per request). */
  failUploads: number[] = [];
  server: Server;
  url = '';
  constructor() {
    this.server = createServer((req, res) => {
      const chunks: Buffer[] = [];
      req.on('data', (c: Buffer) => chunks.push(c));
      req.on('end', () => this.handle(req.method ?? '', req.url ?? '', Buffer.concat(chunks), res));
    });
  }
  async start() {
    await new Promise<void>((r) => this.server.listen(0, '127.0.0.1', r));
    this.url = `http://127.0.0.1:${(this.server.address() as AddressInfo).port}`;
  }
  stop() {
    this.server.close();
  }
  add(name: string, data: Buffer = Buffer.from('x')) {
    this.files.push({ id: `id-${this.files.length}-${name}`, name, data });
  }
  names() {
    return this.files.map((f) => f.name).sort();
  }
  private handle(method: string, url: string, body: Buffer, res: import('node:http').ServerResponse) {
    const json = (status: number, value: unknown) => {
      res.writeHead(status, { 'content-type': 'application/json' });
      res.end(JSON.stringify(value));
    };
    if (url === '/token') return json(200, { access_token: 'fake-access' });
    if (method === 'GET' && url.startsWith('/drive/v3/files')) {
      return json(200, { files: this.files.map((f) => ({ id: f.id, name: f.name, size: String(f.data.length) })) });
    }
    if (method === 'DELETE') {
      this.files = this.files.filter((f) => `/drive/v3/files/${encodeURIComponent(f.id)}` !== url);
      res.writeHead(204);
      return res.end();
    }
    // Resumable upload, step 1: POST JSON {name,parents} -> Location header of a session.
    if (method === 'POST' && url.startsWith('/upload/drive/v3/files?') && url.includes('uploadType=resumable')) {
      const fail = this.failUploads.shift();
      // The body echoes the refresh token on purpose: the server must not copy it into logs.
      if (fail) return json(fail, { error: 'denied SECRET-XYZ' });
      const name = (JSON.parse(body.toString('utf8')) as { name: string }).name;
      this.sessions.push(name);
      res.writeHead(200, { location: `${this.url}/session/${this.sessions.length - 1}` });
      return res.end();
    }
    // Step 2: PUT the file bytes at that location.
    if (method === 'PUT' && url.startsWith('/session/')) {
      const name = this.sessions[Number(url.slice('/session/'.length))] ?? '';
      this.uploads.push(name);
      this.add(name, body);
      return json(200, { id: 'new' });
    }
    return json(404, {});
  }
}

describe('backup upload to Google Drive (ISK-108)', { timeout: 30_000 }, () => {
  let dir = '';
  let temp: ReturnType<typeof makeTempDir>;
  let drive: FakeDrive;
  let config: DriveConfig;
  const opened: { close(): void }[] = [];
  const open = () => {
    const { sqlite } = openDatabase(join(dir, 'isekai.sqlite'));
    opened.push(sqlite);
    return sqlite;
  };
  const logs: string[] = [];
  let tick = Date.UTC(2026, 10, 22, 12);
  const now = () => (tick += 60_000);

  beforeEach(async () => {
    temp = makeTempDir();
    dir = temp.dir;
    logs.length = 0;
    drive = new FakeDrive();
    await drive.start();
    config = { folderId: 'folder', clientId: 'cid', clientSecret: 'csecret', refreshToken: 'rtoken', baseUrl: drive.url, tokenUrl: `${drive.url}/token` };
  });
  afterEach(() => {
    drive.stop();
    for (const db of opened.splice(0)) db.close();
    temp.cleanup();
  });

  const schedule = (drivecfg: DriveConfig | undefined, keep = 28) =>
    startBackupSchedule({ sqlite: open(), dir: join(dir, 'backups'), intervalMs: 2_000_000_000, keep, now, log: (l) => void logs.push(l), ...(drivecfg ? { drive: drivecfg } : {}) });
  const waitFor = async (check: () => boolean) => {
    for (let i = 0; i < 500 && !check(); i++) await new Promise((r) => setTimeout(r, 20));
    expect(check()).toBe(true);
  };

  it('ISK-108_C1_uploads_same_name_and_size', async () => {
    const s = schedule(config);
    await waitFor(() => s.taken() === 1 && drive.files.length === 1);
    const local = s.last()!;
    expect(drive.files).toHaveLength(1);
    expect(local.path.endsWith(drive.files[0]!.name)).toBe(true);
    expect(drive.files[0]!.data.length).toBe(local.bytes);
    await s.stop();
  });

  it('ISK-108_C2_not_configured_skips_with_one_log_line', async () => {
    const s = schedule(undefined);
    await waitFor(() => s.taken() === 1);
    await expect(s.stop()).resolves.toBeUndefined();
    expect(s.taken()).toBe(2);
    expect(logs.filter((l) => l.includes('Google Drive upload skipped'))).toHaveLength(1);
    expect(loadConfig({ DB_PATH: join(dir, 'x.sqlite') }).backup?.drive).toBeUndefined();
  });

  it.each([500, 403])('ISK-108_C3_%i_retries_pending_file_next_round_without_reupload', async (status) => {
    drive.failUploads = [status];
    const s = schedule(config);
    await waitFor(() => logs.some((l) => l.includes('drive upload failed')));
    expect(drive.files).toHaveLength(0);
    expect(s.taken()).toBe(1);
    expect(existsSync(s.last()!.path)).toBe(true); // local copy survives the failed upload
    await s.stop(); // next round: shutdown backup
    expect(s.taken()).toBe(2);
    expect(drive.files).toHaveLength(2);
    expect(drive.uploads).toHaveLength(2);
    expect(new Set(drive.uploads).size).toBe(2);
    await syncBackupsToDrive(createDriveClient(config), join(dir, 'backups'), 28); // already up: nothing uploads again
    expect(drive.uploads).toHaveLength(2);
    expect(drive.files).toHaveLength(2);
  });

  it('ISK-108_C4_prunes_oldest_rotation_file_keeps_game_end_files', async () => {
    for (let i = 0; i < 29; i++) drive.add(`isekai-202610${String(i + 1).padStart(2, '0')}T000000000Z.sqlite`);
    for (const g of ['a', 'b', 'c']) drive.add(`gameend-finale-${g}-20260101T000000000Z.sqlite`);
    await syncBackupsToDrive(createDriveClient(config), join(dir, 'empty'), 28);
    const names = drive.names();
    expect(names).toHaveLength(31);
    expect(names).not.toContain('isekai-20261001T000000000Z.sqlite');
    expect(names.filter((n) => n.startsWith('gameend-'))).toHaveLength(3);
  });

  it('ISK-108_C5_credentials_never_in_log_or_error', async () => {
    const secret = { ...config, refreshToken: 'SECRET-XYZ', clientSecret: 'SECRET-XYZ' };
    drive.failUploads = [500];
    const s = schedule(secret);
    await waitFor(() => logs.some((l) => l.includes('drive upload failed')));
    await s.stop();
    const unreachable = createDriveClient({ ...secret, baseUrl: 'http://127.0.0.1:1', tokenUrl: 'http://127.0.0.1:1/SECRET-XYZ' });
    const error = await unreachable.list().catch((e: Error) => e);
    drive.failUploads = [403];
    const rejected = await syncBackupsToDrive(createDriveClient(secret), join(dir, 'backups'), 28).catch((e: Error) => e);
    for (const text of [...logs, (error as Error).message, rejected instanceof Error ? rejected.message : '']) expect(text).not.toContain('SECRET-XYZ');
    expect(error).toBeInstanceOf(Error);
  });

  it('ISK-108_fix_start_retries_pending', async () => {
    const local = await backupDatabase(open(), join(dir, 'backups'), now()); // fresh file: start takes no backup of its own
    const s = schedule(config);
    await waitFor(() => drive.files.length === 1);
    expect(local.path.endsWith(drive.files[0]!.name)).toBe(true);
    expect(s.taken()).toBe(0);
    await s.stop();
  });

  it('ISK-108_fix_config_all_four_gives_folder_id', () => {
    const env = { DB_PATH: join(dir, 'x.sqlite'), GDRIVE_FOLDER_ID: 'folder-1', GDRIVE_CLIENT_ID: 'cid', GDRIVE_CLIENT_SECRET: 'csecret', GDRIVE_REFRESH_TOKEN: 'rtoken' };
    expect(loadConfig(env).backup?.drive?.folderId).toBe('folder-1');
  });

  it('ISK-108_fix_config_folder_only_throws_name_not_value', () => {
    const run = () => loadConfig({ DB_PATH: join(dir, 'x.sqlite'), GDRIVE_FOLDER_ID: 'FOLDER-SECRET-77' });
    expect(run).toThrow('GDRIVE_CLIENT_ID');
    expect(run).not.toThrow('FOLDER-SECRET-77');
  });

  it('ISK-108_C6_[db]_file_from_drive_restores_with_same_counts', async () => {
    const sqlite = open();
    sqlite.prepare("insert into app_meta (key, value) values ('isk108-a', '1'), ('isk108-b', '2')").run(); // real rows, a fresh DB is all zeros
    const result = await backupDatabase(sqlite, join(dir, 'backups'), now());
    await syncBackupsToDrive(createDriveClient(config), join(dir, 'backups'), 28);
    const downloaded = join(dir, 'from-drive.sqlite');
    writeFileSync(downloaded, drive.files[0]!.data);
    expect(result.bytes).toBe(drive.files[0]!.data.length);
    expect(integrityProblems(downloaded)).toEqual([]);
    const restored = await restoreBackup(downloaded, join(dir, 'restored.sqlite'));
    expect(Object.values(tableCounts(sqlite)).some((n) => n > 0)).toBe(true);
    expect(restored.counts.app_meta).toBeGreaterThanOrEqual(2);
    expect(restored.counts).toEqual(tableCounts(sqlite));
  });
});
