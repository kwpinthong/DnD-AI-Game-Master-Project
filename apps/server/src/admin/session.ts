import { createHash, randomBytes } from 'node:crypto';
import { and, eq, gt, lte } from 'drizzle-orm';
import type { Clock } from '../auth/join.ts';
import type { Db } from '../db/client.ts';
import { adminSession } from '../db/schema.ts';

/**
 * The server owner's admin token (GEN-061, Q-058; ISK-116). There is no owner account: the admin code
 * (checked against the hash of ADMIN_PASSWORD, or ADMIN_CODE_HASH) is exchanged for a random token that lasts 12 hours.
 * Tokens live in the admin_session table keyed by their SHA-256 (the token itself is never kept), so a restart or
 * deploy keeps the owner signed in. A row counts only while its secret fingerprint is the server's current one:
 * a new admin password drops every older session. Nothing here is ever logged.
 */
export const ADMIN_SESSION_TTL_MS = 12 * 60 * 60 * 1000;

const digest = (token: string) => createHash('sha256').update(token).digest('hex');

export interface AdminSessions {
  issue(): { token: string; expiresAt: number };
  valid(token: string | undefined): boolean;
  revoke(token: string | undefined): void;
}

export function createAdminSessions(db: Db, now: Clock, secretFingerprint: string): AdminSessions {
  return {
    issue() {
      const t = now();
      db.delete(adminSession).where(lte(adminSession.expiresAt, t)).run();
      const token = randomBytes(32).toString('base64url');
      const expiresAt = t + ADMIN_SESSION_TTL_MS;
      db.insert(adminSession).values({ tokenSha256: digest(token), expiresAt, secretFingerprint, createdAt: t }).run();
      return { token, expiresAt };
    },
    valid(token) {
      if (!token) return false;
      const row = db
        .select({ expiresAt: adminSession.expiresAt })
        .from(adminSession)
        .where(and(eq(adminSession.tokenSha256, digest(token)), eq(adminSession.secretFingerprint, secretFingerprint), gt(adminSession.expiresAt, now())))
        .get();
      return row !== undefined;
    },
    revoke(token) {
      if (token) db.delete(adminSession).where(eq(adminSession.tokenSha256, digest(token))).run();
    },
  };
}
