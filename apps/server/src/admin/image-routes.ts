import { createHash } from 'node:crypto';
import type { ImageUploadResponse } from '@isekai/protocol';
import { eq } from 'drizzle-orm';
import type { FastifyError, FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { Clock } from '../auth/join.ts';
import { sendError } from '../auth/routes.ts';
import type { Db } from '../db/client.ts';
import { imageAsset } from '../db/schema.ts';

export const MAX_IMAGE_BYTES = 204_800;
const TOO_BIG = { code: 'image_too_large', message: 'รูปใหญ่เกิน 200 KB' } as const;
const UNSUPPORTED = { code: 'unsupported_image', message: 'รับเฉพาะ PNG หรือ WebP' } as const;
const NOT_FOUND = { code: 'image_not_found', message: 'ไม่พบรูปนี้' } as const;
const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47]);

/** By the first bytes only: the content-type header is not trusted. */
function mimeOf(bytes: Buffer): 'image/png' | 'image/webp' | undefined {
  if (bytes.subarray(0, 4).equals(PNG_MAGIC)) return 'image/png';
  if (bytes.length >= 12 && bytes.toString('latin1', 0, 4) === 'RIFF' && bytes.toString('latin1', 8, 12) === 'WEBP') return 'image/webp';
  return undefined;
}

/**
 * ISK-120: the server owner uploads an icon as the raw file (PNG / WebP, at most 200 KB), kept in image_asset so the
 * SQLite backup carries it; id = sha-256 hex, so the same file is one row. Anyone reads it back by id (no login).
 */
export function registerImageRoutes(
  app: FastifyInstance,
  db: Db,
  now: Clock,
  refuse: (request: FastifyRequest, reply: FastifyReply) => boolean,
) {
  // Own plugin scope: the raw-body parsers and the error mapping reach this route only.
  void app.register(async (scope) => {
    scope.addContentTypeParser(['image/png', 'image/webp', 'application/octet-stream'], { parseAs: 'buffer' }, (_request, body, done) => done(null, body));
    scope.setErrorHandler<FastifyError>((error, _request, reply) => {
      if (error.code === 'FST_ERR_CTP_BODY_TOO_LARGE') return sendError(reply, 413, TOO_BIG);
      if (error.code === 'FST_ERR_CTP_INVALID_MEDIA_TYPE') return sendError(reply, 415, UNSUPPORTED);
      throw error;
    });
    // onRequest: the token is checked before the body is read.
    const admin = async (request: FastifyRequest, reply: FastifyReply) => {
      if (refuse(request, reply)) return reply;
    };
    scope.post('/api/admin/images', { bodyLimit: 1024 * 1024, onRequest: admin }, async (request, reply) => {
      const bytes = request.body;
      if (!Buffer.isBuffer(bytes)) return sendError(reply, 415, UNSUPPORTED);
      if (bytes.length > MAX_IMAGE_BYTES) return sendError(reply, 413, TOO_BIG);
      const mime = mimeOf(bytes);
      if (!mime) return sendError(reply, 415, UNSUPPORTED);
      const id = createHash('sha256').update(bytes).digest('hex');
      db.insert(imageAsset).values({ id, mime, bytes, size: bytes.length, createdAt: now() }).onConflictDoNothing().run();
      const body: ImageUploadResponse = { id };
      return reply.code(201).send(body);
    });
  });

  app.get<{ Params: { id: string } }>('/api/images/:id', async (request, reply) => {
    const { id } = request.params;
    const row = /^[0-9a-f]{64}$/.test(id) ? db.select().from(imageAsset).where(eq(imageAsset.id, id)).get() : undefined;
    if (!row) return sendError(reply, 404, NOT_FOUND);
    return reply
      .header('content-type', row.mime)
      .header('cache-control', 'public, max-age=31536000, immutable')
      .header('x-content-type-options', 'nosniff')
      .send(row.bytes);
  });
}
