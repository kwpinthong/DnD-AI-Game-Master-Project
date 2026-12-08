import { createHash } from 'node:crypto';
import { existsSync, writeFileSync } from 'node:fs';
import { createServer, type Server, type ServerResponse } from 'node:http';
import { join } from 'node:path';
import type { AddressInfo } from 'node:net';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { backupDatabase, integrityProblems, restoreBackup, tableCounts } from '../src/backup/backup.ts';
import { createS3Client, signV4, syncBackupsOffsite, type S3Config } from '../src/backup/s3.ts';
import { startBackupSchedule } from '../src/backup/schedule.ts';
import { loadConfig } from '../src/config.ts';
import { openDatabase } from '../src/db/client.ts';
import { makeTempDir } from './helpers.ts';

/** Offsite backups to an S3-compatible bucket (fake path-style S3 over HTTP; credentials are fake). */

interface Stored { name: string; data: Buffer }

class FakeS3 {
  files: Stored[] = [];
  uploads: string[] = [];
  /** Statuses to answer the next PUT requests with (shifted one per request). */
  failUploads: number[] = [];
  /** Every request carried a SigV4 authorization and a matching payload hash. */
  signed = true;
  server: Server;
  url = '';
  bucket: string;
  constructor(bucket: string) {
    this.bucket = bucket;
    this.server = createServer((req, res) => {
      const chunks: Buffer[] = [];
      req.on('data', (c: Buffer) => chunks.push(c));
      req.on('end', () => this.handle(req, Buffer.concat(chunks), res));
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
    this.files.push({ name, data });
  }
  names() {
    return this.files.map((f) => f.name).sort();
  }
  private handle(req: import('node:http').IncomingMessage, body: Buffer, res: ServerResponse) {
    const auth = String(req.headers.authorization ?? '');
    const hash = createHash('sha256').update(body).digest('hex');
    if (!auth.startsWith('AWS4-HMAC-SHA256 Credential=') || req.headers['x-amz-content-sha256'] !== hash) this.signed = false;
    const url = new URL(req.url ?? '', this.url);
    const prefix = `/${this.bucket}`;
    if (req.method === 'GET' && url.pathname === prefix && url.searchParams.get('list-type') === '2') {
      const items = this.files.map((f) => `<Contents><Key>${f.name}</Key><Size>${f.data.length}</Size></Contents>`).join('');
      res.writeHead(200, { 'content-type': 'application/xml' });
      return res.end(`<?xml version="1.0"?><ListBucketResult>${items}</ListBucketResult>`);
    }
    const key = url.pathname.slice(prefix.length + 1);
    if (req.method === 'PUT' && url.pathname.startsWith(`${prefix}/`)) {
      const fail = this.failUploads.shift();
      // The body echoes the secret on purpose: the server must not copy it into logs.
      if (fail) {
        res.writeHead(fail);
        return res.end('<Error>denied SECRET-XYZ</Error>');
      }
      this.uploads.push(key);
      this.files = this.files.filter((f) => f.name !== key);
      this.add(key, body);
      res.writeHead(200);
      return res.end();
    }
    if (req.method === 'DELETE' && url.pathname.startsWith(`${prefix}/`)) {
      this.files = this.files.filter((f) => f.name !== key);
      res.writeHead(204);
      return res.end();
    }
    res.writeHead(404);
    res.end();
  }
}

describe('SigV4 signer', () => {
  it('matches the AWS documented GET Object example', () => {
    // https://docs.aws.amazon.com/AmazonS3/latest/API/sig-v4-header-based-auth.html (Example: GET Object)
    const headers = signV4({
      method: 'GET',
      url: new URL('https://examplebucket.s3.amazonaws.com/test.txt'),
      headers: { range: 'bytes=0-9' },
      region: 'us-east-1',
      accessKeyId: 'AKIAIOSFODNN7EXAMPLE',
      secretAccessKey: 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY',
      now: new Date(Date.UTC(2013, 4, 24)),
    });
    expect(headers.authorization).toBe(
      'AWS4-HMAC-SHA256 Credential=AKIAIOSFODNN7EXAMPLE/20130524/us-east-1/s3/aws4_request, SignedHeaders=host;range;x-amz-content-sha256;x-amz-date, Signature=f0e8bdb87c964420e857bd35b5d6ed310bd44f0170aba48dd91039c6036bdb41',
    );
  });
});

describe('backup upload to an S3-compatible bucket', { timeout: 30_000 }, () => {
  let dir = '';
  let temp: ReturnType<typeof makeTempDir>;
  let s3: FakeS3;
  let config: S3Config;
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
    s3 = new FakeS3('isekai-bucket');
    await s3.start();
    config = { endpoint: s3.url, bucket: 'isekai-bucket', region: 'auto', accessKeyId: 'kid', secretAccessKey: 'ksecret', pathStyle: true };
  });
  afterEach(() => {
    s3.stop();
    for (const db of opened.splice(0)) db.close();
    temp.cleanup();
  });

  const schedule = (offsite: S3Config | undefined, keep = 28) =>
    startBackupSchedule({ sqlite: open(), dir: join(dir, 'backups'), intervalMs: 2_000_000_000, keep, now, log: (l) => void logs.push(l), ...(offsite ? { offsite } : {}) });
  const waitFor = async (check: () => boolean) => {
    for (let i = 0; i < 500 && !check(); i++) await new Promise((r) => setTimeout(r, 20));
    expect(check()).toBe(true);
  };

  it('uploads the backup with the same name and size, signed', async () => {
    const s = schedule(config);
    await waitFor(() => s.taken() === 1 && logs.some((l) => l.startsWith('[backup] offsite: uploaded')));
    const local = s.last()!;
    expect(s3.files).toHaveLength(1);
    expect(local.path.endsWith(s3.files[0]!.name)).toBe(true);
    expect(s3.files[0]!.data.length).toBe(local.bytes);
    expect(s3.signed).toBe(true);
    await s.stop();
  });

  it('not configured: skips with one log line', async () => {
    const s = schedule(undefined);
    await waitFor(() => s.taken() === 1);
    await s.stop();
    expect(s.taken()).toBe(2);
    expect(logs.filter((l) => l.includes('offsite upload skipped'))).toHaveLength(1);
    expect(loadConfig({ DB_PATH: join(dir, 'x.sqlite') }).backup?.offsite).toBeUndefined();
  });

  it.each([500, 403])('HTTP %i: pending file uploads next round, nothing twice', async (status) => {
    s3.failUploads = [status];
    const s = schedule(config);
    await waitFor(() => logs.some((l) => l.includes('offsite upload failed')));
    expect(s3.files).toHaveLength(0);
    expect(existsSync(s.last()!.path)).toBe(true); // local copy survives the failed upload
    await s.stop(); // next round: shutdown backup
    expect(s3.files).toHaveLength(2);
    expect(new Set(s3.uploads).size).toBe(2);
    await syncBackupsOffsite(createS3Client(config), join(dir, 'backups'), 28);
    expect(s3.uploads).toHaveLength(2);
  });

  it('prunes the oldest rotation file, keeps end-of-game files', async () => {
    for (let i = 0; i < 29; i++) s3.add(`isekai-202610${String(i + 1).padStart(2, '0')}T000000000Z.sqlite`);
    for (const g of ['a', 'b', 'c']) s3.add(`gameend-finale-${g}-20260101T000000000Z.sqlite`);
    await syncBackupsOffsite(createS3Client(config), join(dir, 'empty'), 28);
    const names = s3.names();
    expect(names).toHaveLength(31);
    expect(names).not.toContain('isekai-20261001T000000000Z.sqlite');
    expect(names.filter((n) => n.startsWith('gameend-'))).toHaveLength(3);
  });

  it('credentials never reach a log line or an error', async () => {
    const secret = { ...config, accessKeyId: 'SECRET-XYZ', secretAccessKey: 'SECRET-XYZ' };
    s3.failUploads = [500];
    const s = schedule(secret);
    await waitFor(() => logs.some((l) => l.includes('offsite upload failed')));
    await s.stop();
    const unreachable = await createS3Client({ ...secret, endpoint: 'http://127.0.0.1:1' }).list().catch((e: Error) => e);
    expect(unreachable).toBeInstanceOf(Error);
    for (const text of [...logs, (unreachable as Error).message]) expect(text).not.toContain('SECRET-XYZ');
  });

  it('virtual-hosted style puts the bucket in the host', async () => {
    const seen: string[] = [];
    const real = globalThis.fetch;
    globalThis.fetch = (async (url: URL) => {
      seen.push(String(url));
      return new Response('<ListBucketResult></ListBucketResult>');
    }) as typeof fetch;
    try {
      await createS3Client({ ...config, endpoint: 'https://t3.storageapi.dev', pathStyle: false }).list();
    } finally {
      globalThis.fetch = real;
    }
    expect(seen).toEqual(['https://isekai-bucket.t3.storageapi.dev/?list-type=2']);
  });

  it('config: all variables give the bucket; region defaults to auto', () => {
    const env = { DB_PATH: join(dir, 'x.sqlite'), BACKUP_S3_BUCKET: 'b-1', BACKUP_S3_ENDPOINT: 'https://t3.storageapi.dev', BACKUP_S3_ACCESS_KEY_ID: 'k', BACKUP_S3_SECRET_ACCESS_KEY: 's' };
    const offsite = loadConfig(env).backup?.offsite;
    expect(offsite).toMatchObject({ bucket: 'b-1', region: 'auto' });
    expect(offsite?.pathStyle).toBeUndefined();
    expect(loadConfig({ ...env, BACKUP_S3_PATH_STYLE: '1' }).backup?.offsite?.pathStyle).toBe(true);
  });

  it('config: bucket without keys throws the variable name, not a value', () => {
    const run = () => loadConfig({ DB_PATH: join(dir, 'x.sqlite'), BACKUP_S3_BUCKET: 'BUCKET-SECRET-77' });
    expect(run).toThrow('BACKUP_S3_ENDPOINT');
    expect(run).not.toThrow('BUCKET-SECRET-77');
    const badEndpoint = { DB_PATH: join(dir, 'x.sqlite'), BACKUP_S3_BUCKET: 'b', BACKUP_S3_ENDPOINT: 'https://host/b', BACKUP_S3_ACCESS_KEY_ID: 'k', BACKUP_S3_SECRET_ACCESS_KEY: 's' };
    expect(() => loadConfig(badEndpoint)).toThrow('BACKUP_S3_ENDPOINT');
  });

  it('[db] a file from the bucket restores with the same counts', async () => {
    const sqlite = open();
    sqlite.prepare("insert into app_meta (key, value) values ('s3-a', '1'), ('s3-b', '2')").run();
    const result = await backupDatabase(sqlite, join(dir, 'backups'), now());
    await syncBackupsOffsite(createS3Client(config), join(dir, 'backups'), 28);
    const downloaded = join(dir, 'from-bucket.sqlite');
    writeFileSync(downloaded, s3.files[0]!.data);
    expect(result.bytes).toBe(s3.files[0]!.data.length);
    expect(integrityProblems(downloaded)).toEqual([]);
    const restored = await restoreBackup(downloaded, join(dir, 'restored.sqlite'));
    expect(restored.counts).toEqual(tableCounts(sqlite));
  });
});
