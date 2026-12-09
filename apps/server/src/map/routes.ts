import type { FastifyInstance } from 'fastify';
import { and, eq, isNull, ne } from 'drizzle-orm';
import type { GameAssets } from '../assets/load.ts';
import { memberRowForToken, type Clock } from '../auth/join.ts';
import { bearerToken, noSession, sendError } from '../auth/routes.ts';
import type { Db } from '../db/client.ts';
import { member } from '../db/schema.ts';
import { mapViewOf } from './view.ts';

/** GET /api/game/map (ISK-154): the caller's map; the GM sees everything, or `?as=<memberId>` as that player. */
export function registerMapRoutes(app: FastifyInstance, db: Db, now: Clock, assets: GameAssets) {
  app.get('/api/game/map', async (request, reply) => {
    const token = bearerToken(request.headers.authorization);
    const me = token ? memberRowForToken(db, token, now) : undefined;
    if (!me) return sendError(reply, 401, noSession(request.headers.authorization));
    const as = (request.query as { as?: unknown }).as;
    if (as === undefined) return reply.send(mapViewOf(db, assets, me.gameId, me.id, undefined, now()));
    if (me.role !== 'gm') return sendError(reply, 403, { code: 'forbidden', message: 'ดูแมพแบบผู้เล่นคนอื่นได้เฉพาะ GM' });
    const target =
      typeof as === 'string'
        ? db.select({ id: member.id }).from(member).where(and(eq(member.id, as), eq(member.gameId, me.gameId), isNull(member.kickedAt), ne(member.role, 'gm'))).get()
        : undefined;
    if (!target) return sendError(reply, 404, { code: 'member_not_found', message: 'ไม่พบผู้เล่นคนนี้ในเกม' });
    return reply.send(mapViewOf(db, assets, me.gameId, me.id, target.id, now()));
  });
}
