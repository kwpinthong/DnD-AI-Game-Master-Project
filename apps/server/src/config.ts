import { createHash, createHmac } from 'node:crypto';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { hashSecretSync, isSecretHash } from './auth/pin.ts';
import type { S3Config } from './backup/s3.ts';
import type { BackupConfig } from './backup/schedule.ts';

export interface ServerConfig {
  host: string;
  port: number;
  /** The SQLite file. On Railway it must be on the volume (e.g. /data/isekai.sqlite). */
  dbPath: string;
  /** Browser origins allowed to call the API (CORS). The web app is hosted separately (Q-031). */
  webOrigins?: string[];
  /**
   * scrypt hash of the create code needed to create a game (Q-021). The code itself never reaches
   * the server's config. Without it, POST /api/games answers 503 and nobody can create a game.
   */
  createCodeHash?: string;
  /**
   * scrypt hash of the server owner's admin code (GEN-061, Q-058): it opens the AI usage dashboard.
   * Without it the dashboard is closed for everyone (POST /api/admin/session answers 503).
   */
  adminCodeHash?: string;
  /** Stable digest of the admin secret (never the secret): ISK-116 drops sessions when it changes. */
  adminSecretFingerprint?: string;
  /** Scheduled backups of the DB (GEN-037); none when left out (tests) or BACKUP_INTERVAL_HOURS=0. */
  backup?: BackupConfig;
  /** Q-364: extract an ended game's lore + feedback this long after it ended (LEARNING_AUTO_EXTRACT_HOURS); none = off (tests). */
  learningAutoExtractMs?: number;
}

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

/** Variables a production start cannot guess: a wrong guess loses data (DB_PATH). */
const REQUIRED_IN_PRODUCTION = ['DB_PATH'] as const;

/**
 * Reads HOST, PORT, DB_PATH, WEB_ORIGIN, CREATE_CODE (or CREATE_CODE_HASH) and ADMIN_PASSWORD (or ADMIN_CODE_HASH).
 * Dev defaults: 127.0.0.1, 3000, <repo>/data/isekai.sqlite, the Vite dev origin.
 * NODE_ENV=production: HOST defaults to 0.0.0.0, DB_PATH is required, WEB_ORIGIN is optional (none = same-origin only).
 */
export function loadConfig(env: Record<string, string | undefined>, log: (line: string) => void = () => {}): ServerConfig {
  const production = env.NODE_ENV === 'production';
  const value = (name: string) => env[name]?.trim() || undefined;

  if (production) {
    const missing = REQUIRED_IN_PRODUCTION.filter((name) => value(name) === undefined);
    if (missing.length > 0) {
      throw new Error(`NODE_ENV=production needs these environment variables: ${missing.join(', ')}`);
    }
  }

  const port = Number(value('PORT') ?? '3000');
  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    throw new Error(`PORT must be a whole number from 0 to 65535, got "${env.PORT}"`);
  }

  const webOrigins = (value('WEB_ORIGIN') ?? (production ? '' : 'http://localhost:5173'))
    .split(',')
    .map((origin) => origin.trim().replace(/\/+$/, ''))
    .filter(Boolean);
  for (const origin of webOrigins) {
    if (!isOrigin(origin)) {
      throw new Error(`WEB_ORIGIN must be origins like https://<site>.netlify.app (no path), got "${origin}"`);
    }
  }

  const dbPath = value('DB_PATH');
  // A direct value (ADMIN_PASSWORD / CREATE_CODE) wins over *_HASH; only its hash is kept (ISK-115).
  const secretHash = (directName: string, hashName: string, script: string, what: string) => {
    const direct = value(directName);
    const hash = value(hashName);
    if (direct !== undefined) {
      if ([...direct].length < 8) throw new Error(`${directName} must be at least 8 characters`);
      if (hash !== undefined) log(`[config] ${directName} is set: ${hashName} ignored`);
      return { hash: hashSecretSync(direct), direct };
    }
    if (hash !== undefined && !isSecretHash(hash)) {
      // The value is not printed: it may be the code itself pasted by mistake.
      throw new Error(`${hashName} must be a hash from "pnpm --filter @isekai/server run ${script}" (scrypt$...), not the ${what} itself`);
    }
    return { hash, direct };
  };
  const create = secretHash('CREATE_CODE', 'CREATE_CODE_HASH', 'create-code:hash', 'create code');
  const admin = secretHash('ADMIN_PASSWORD', 'ADMIN_CODE_HASH', 'admin-code:hash', 'admin code');
  const createCodeHash = create.hash;
  const adminCodeHash = admin.hash;
  const adminSecretFingerprint = admin.direct !== undefined
    ? createHmac('sha256', 'isekai-admin-fingerprint-v1').update(admin.direct).digest('hex')
    : adminCodeHash !== undefined
      ? createHash('sha256').update(adminCodeHash).digest('hex')
      : undefined;
  const resolvedDbPath = dbPath ? resolve(dbPath) : resolve(repoRoot, 'data', 'isekai.sqlite');
  const backup = backupConfig(value, resolvedDbPath);
  const extractText = value('LEARNING_AUTO_EXTRACT_HOURS') ?? '24';
  const extractHours = Number(extractText);
  if (!Number.isFinite(extractHours) || extractHours < 0) {
    throw new Error(`LEARNING_AUTO_EXTRACT_HOURS must be a number of hours, 0 or more (0 = off), got "${extractText}"`);
  }
  return {
    host: value('HOST') ?? (production ? '0.0.0.0' : '127.0.0.1'),
    port,
    dbPath: resolvedDbPath,
    webOrigins,
    ...(createCodeHash ? { createCodeHash } : {}),
    ...(adminCodeHash ? { adminCodeHash } : {}),
    ...(adminSecretFingerprint ? { adminSecretFingerprint } : {}),
    ...(backup ? { backup } : {}),
    ...(extractHours > 0 ? { learningAutoExtractMs: Math.round(extractHours * 3_600_000) } : {}),
  };
}

/** Default every 6 hours (ADR Hosting) and keep 28 = 7 days of them. */
export const BACKUP_DEFAULTS = { intervalHours: 6, keep: 28 } as const;

/**
 * BACKUP_DIR (default `backups/` next to the DB, so on the Railway volume), BACKUP_INTERVAL_HOURS
 * (0 = no backup job) and BACKUP_KEEP (how many to keep).
 */
function backupConfig(value: (name: string) => string | undefined, dbPath: string): BackupConfig | undefined {
  const hoursText = value('BACKUP_INTERVAL_HOURS') ?? String(BACKUP_DEFAULTS.intervalHours);
  const hours = Number(hoursText);
  if (!Number.isFinite(hours) || hours < 0) {
    throw new Error(`BACKUP_INTERVAL_HOURS must be a number of hours, 0 or more (0 = no backups), got "${hoursText}"`);
  }
  const keepText = value('BACKUP_KEEP') ?? String(BACKUP_DEFAULTS.keep);
  const keep = Number(keepText);
  if (!Number.isInteger(keep) || keep < 1) throw new Error(`BACKUP_KEEP must be a whole number, 1 or more, got "${keepText}"`);
  if (hours === 0) return undefined;
  const dir = value('BACKUP_DIR');
  return { dir: dir ? resolve(dir) : resolve(dirname(dbPath), 'backups'), intervalMs: Math.round(hours * 3_600_000), keep, ...offsiteConfig(value) };
}

/**
 * BACKUP_S3_BUCKET turns the offsite upload on; then endpoint and both keys are required. On Railway they are
 * references to a Bucket's variables (e.g. BACKUP_S3_ENDPOINT=${{bucket.ENDPOINT}}). Errors name the variable, never a value.
 */
function offsiteConfig(value: (name: string) => string | undefined): { offsite?: S3Config } {
  const bucket = value('BACKUP_S3_BUCKET');
  if (!bucket) return {};
  const [endpoint, accessKeyId, secretAccessKey] = ['BACKUP_S3_ENDPOINT', 'BACKUP_S3_ACCESS_KEY_ID', 'BACKUP_S3_SECRET_ACCESS_KEY'].map((name) => {
    const v = value(name);
    if (!v) throw new Error(`${name} is required when BACKUP_S3_BUCKET is set`);
    return v;
  });
  if (!/^https?:\/\/[^/]+\/?$/.test(endpoint!)) throw new Error('BACKUP_S3_ENDPOINT must be an origin like https://host (no path)');
  const pathStyle = value('BACKUP_S3_PATH_STYLE');
  if (pathStyle !== undefined && pathStyle !== '0' && pathStyle !== '1') throw new Error('BACKUP_S3_PATH_STYLE must be 0 or 1');
  return {
    offsite: {
      endpoint: endpoint!,
      bucket,
      region: value('BACKUP_S3_REGION') ?? 'auto',
      accessKeyId: accessKeyId!,
      secretAccessKey: secretAccessKey!,
      ...(pathStyle === '1' ? { pathStyle: true } : {}),
    },
  };
}

function isOrigin(candidate: string): boolean {
  try {
    const url = new URL(candidate);
    return (url.protocol === 'https:' || url.protocol === 'http:') && url.origin === candidate;
  } catch {
    return false;
  }
}
