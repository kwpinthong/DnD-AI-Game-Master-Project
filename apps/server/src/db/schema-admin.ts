import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';

/**
 * ISK-116: the server owner's admin sessions, kept across restarts. Only the SHA-256 of a token is stored;
 * `secret_fingerprint` is the admin password's fingerprint when it was issued (a new password drops every row's use).
 */
export const adminSession = sqliteTable('admin_session', {
  tokenSha256: text('token_sha256').primaryKey(),
  expiresAt: integer('expires_at').notNull(),
  secretFingerprint: text('secret_fingerprint').notNull(),
  createdAt: integer('created_at').notNull(),
});
