import { blob, integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';

/**
 * ISK-120: an icon the server owner uploaded (PNG / WebP, at most 200 KB). Kept in the DB so the SQLite backup
 * carries it. `id` = sha-256 hex of `bytes`, so the same file is one row.
 */
export const imageAsset = sqliteTable('image_asset', {
  id: text('id').primaryKey(),
  mime: text('mime').notNull(),
  bytes: blob('bytes', { mode: 'buffer' }).notNull(),
  size: integer('size').notNull(),
  createdAt: integer('created_at').notNull(),
});
