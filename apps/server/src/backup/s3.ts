import { createHash, createHmac } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { basename } from 'node:path';
import { listBackups, listGameEndBackups } from './backup.ts';

/**
 * Copies of the backup files in one S3-compatible bucket (Railway Bucket, Cloudflare R2, ...), over plain `fetch`
 * with AWS Signature V4 (no SDK). Replaces the Google Drive upload of ISK-108. Errors carry only the HTTP status,
 * never a response body or a credential.
 */

export interface S3Config {
  /** API origin without the bucket, e.g. https://t3.storageapi.dev (Railway) or https://<account>.r2.cloudflarestorage.com. */
  endpoint: string;
  bucket: string;
  /** `auto` for Railway Buckets and R2. */
  region: string;
  accessKeyId: string;
  secretAccessKey: string;
  /** Bucket in the path (endpoint/bucket/key) instead of the host (bucket.endpoint/key); older Railway buckets and tests. */
  pathStyle?: boolean;
}

export interface OffsiteFile {
  name: string;
  size?: number;
}

export interface OffsiteClient {
  list(): Promise<OffsiteFile[]>;
  upload(path: string): Promise<void>;
  remove(name: string): Promise<void>;
}

const sha256 = (data: string | Buffer) => createHash('sha256').update(data).digest('hex');
const hmac = (key: string | Buffer, data: string) => createHmac('sha256', key).update(data).digest();
const rfc3986 = (s: string) => encodeURIComponent(s).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);

export interface SignInput {
  method: string;
  url: URL;
  /** Extra headers to sign and send (lower-case names); host, x-amz-date and x-amz-content-sha256 are added. */
  headers?: Record<string, string>;
  body?: Buffer;
  region: string;
  accessKeyId: string;
  secretAccessKey: string;
  now: Date;
}

/** AWS Signature V4 for service s3. Returns the headers to send (without host, which fetch sets from the URL). */
export function signV4(input: SignInput): Record<string, string> {
  const amzDate = input.now.toISOString().replace(/[-:]|\.\d{3}/g, '');
  const day = amzDate.slice(0, 8);
  const payloadHash = sha256(input.body ?? '');
  const signed: Record<string, string> = { ...input.headers, host: input.url.host, 'x-amz-content-sha256': payloadHash, 'x-amz-date': amzDate };
  const names = Object.keys(signed).map((n) => n.toLowerCase()).sort();
  const canonicalHeaders = names.map((n) => `${n}:${String(signed[n]).trim()}\n`).join('');
  const query = [...input.url.searchParams]
    .map(([k, v]) => [rfc3986(k), rfc3986(v)] as const)
    .sort(([a, x], [b, y]) => (a === b ? (x < y ? -1 : 1) : a < b ? -1 : 1))
    .map(([k, v]) => `${k}=${v}`)
    .join('&');
  const canonicalRequest = [input.method, input.url.pathname, query, canonicalHeaders, names.join(';'), payloadHash].join('\n');
  const scope = `${day}/${input.region}/s3/aws4_request`;
  const stringToSign = ['AWS4-HMAC-SHA256', amzDate, scope, sha256(canonicalRequest)].join('\n');
  const key = hmac(hmac(hmac(hmac(`AWS4${input.secretAccessKey}`, day), input.region), 's3'), 'aws4_request');
  const signature = createHmac('sha256', key).update(stringToSign).digest('hex');
  const { host: _host, ...headers } = signed;
  return {
    ...headers,
    authorization: `AWS4-HMAC-SHA256 Credential=${input.accessKeyId}/${scope}, SignedHeaders=${names.join(';')}, Signature=${signature}`,
  };
}

export function createS3Client(config: S3Config): OffsiteClient {
  const origin = new URL(config.endpoint);
  const secrets = [config.accessKeyId, config.secretAccessKey].filter((s) => s.length > 0);
  const scrub = (text: string) => secrets.reduce((t, s) => t.split(s).join('***'), text);

  const urlOf = (key: string) =>
    config.pathStyle
      ? new URL(key ? `/${config.bucket}/${key}` : `/${config.bucket}`, origin)
      : new URL(`/${key}`, `${origin.protocol}//${config.bucket}.${origin.host}`);

  async function call(what: string, method: string, url: URL, body?: Buffer): Promise<Response> {
    const headers = signV4({ method, url, region: config.region, accessKeyId: config.accessKeyId, secretAccessKey: config.secretAccessKey, now: new Date(), ...(body ? { body } : {}) });
    let response: Response;
    try {
      // timeout: upload() shares the backup chain, a hung bucket must not stall backups or shutdown
      response = await fetch(url, { method, headers, ...(body ? { body } : {}), signal: AbortSignal.timeout(120_000) });
    } catch (error) {
      throw new Error(scrub(`offsite ${what} failed: ${error instanceof Error ? error.message : String(error)}`));
    }
    if (!response.ok) throw new Error(`offsite ${what} failed: HTTP ${response.status}`);
    return response;
  }

  return {
    async list() {
      // shortcut: one page (1000 keys), add continuation-token when the bucket nears 1000 files
      const url = urlOf('');
      url.searchParams.set('list-type', '2');
      const xml = await (await call('list', 'GET', url)).text();
      return [...xml.matchAll(/<Contents>([\s\S]*?)<\/Contents>/g)].map(([, item]) => {
        const name = /<Key>([^<]*)<\/Key>/.exec(item!)?.[1] ?? '';
        const size = /<Size>(\d+)<\/Size>/.exec(item!)?.[1];
        return { name, ...(size === undefined ? {} : { size: Number(size) }) };
      });
    },
    async upload(path) {
      await call('upload', 'PUT', urlOf(basename(path)), readFileSync(path));
    },
    async remove(name) {
      await call('delete', 'DELETE', urlOf(name));
    },
  };
}

/**
 * Uploads every local backup (rotation and end-of-game) whose name the bucket does not have yet, then keeps only the
 * newest `keep` rotation files there. End-of-game files are never deleted. Returns the uploaded names.
 */
export async function syncBackupsOffsite(client: OffsiteClient, dir: string, keep: number): Promise<string[]> {
  const remote = await client.list();
  const have = new Set(remote.map((f) => f.name));
  const uploaded: string[] = [];
  for (const path of [...listBackups(dir), ...listGameEndBackups(dir)].reverse()) {
    const name = basename(path);
    if (have.has(name)) continue;
    await client.upload(path);
    uploaded.push(name);
  }
  const rotation = (uploaded.length > 0 ? await client.list() : remote)
    .filter((f) => f.name.startsWith('isekai-') && f.name.endsWith('.sqlite'))
    .sort((a, b) => b.name.localeCompare(a.name));
  for (const file of rotation.slice(keep)) await client.remove(file.name);
  return uploaded;
}
