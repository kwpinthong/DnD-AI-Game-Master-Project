import type { MapView, Scenario } from '@isekai/protocol';
import { and, eq, isNull } from 'drizzle-orm';
import type { GameAssets } from '../assets/load.ts';
import type { DbOrTx } from '../db/client.ts';
import { character, member } from '../db/schema.ts';
import { ensurePhaseState } from '../room/store.ts';
import { getGameScenario } from '../scenario/store.ts';
import { PLACE_TAG, placeMap } from '../travel/rules.ts';
import { travelSheetOf } from '../travel/service.ts';
import { ASTRAL_PLANE, knownPlacesOf, namesVisibleTo, presenceOf, presencesInGame } from '../visibility/store.ts';
import { otherCharacterView } from '../visibility/views.ts';

/**
 * The map for one viewer (ISK-154). A stored place (a scenario id, else the Thai Location name) becomes the
 * scenario's place id; one that matches neither is skipped. `asMemberId` = the GM looking as that player.
 * A GM viewer without `asMemberId` gets their own view: every place clear, everybody placed.
 */
export function mapViewOf(db: DbOrTx, assets: GameAssets, gameId: string, viewerMemberId: string, asMemberId?: string, now = Date.now()): MapView {
  const isGm = db.select({ role: member.role }).from(member).where(eq(member.id, viewerMemberId)).get()?.role === 'gm';
  const memberId = asMemberId ?? (isGm ? null : viewerMemberId);
  const phase = ensurePhaseState(db, gameId, now).phase;
  const timeOfDay = phase === 'HESPERION' || phase === 'NOCTHERION' ? ('night' as const) : ('day' as const);
  const scenario: Scenario | null = getGameScenario(db, gameId);
  const locations = scenario?.locations ?? [];
  const idOf = (raw: string) => (locations.find((l) => l.id === raw) ?? locations.find((l) => l.name === raw))?.id ?? null;
  const map = placeMap(assets);
  const presences = presencesInGame(db, gameId).flatMap((p) => {
    const placeId = idOf(p.locationId);
    return p.locationId === ASTRAL_PLANE || placeId === null ? [] : [{ p, placeId }];
  });

  const viewing = memberId === null ? null : db.select({ name: member.name }).from(member).where(eq(member.id, memberId)).get();
  const base = { phase, timeOfDay, viewer: isGm ? ('gm' as const) : ('player' as const), viewingAs: asMemberId !== undefined && viewing ? { memberId: asMemberId, name: viewing.name } : null };

  const characters = db.select({ character }).from(character).innerJoin(member, eq(member.id, character.memberId)).where(and(eq(member.gameId, gameId), isNull(member.kickedAt))).all();
  const personOf = (p: (typeof presences)[number], knows: (id: string) => boolean) => {
    const c = characters.find((x) => x.character.memberId === p.p.memberId)?.character;
    if (!c) return [];
    const v = otherCharacterView(c, p.p, knows(c.memberId));
    return [{ ref: v.ref, name: v.name, avatarId: v.avatarId, placeId: p.placeId }];
  };

  if (memberId === null) {
    return {
      ...base,
      you: null,
      places: locations.map((l) => {
        const place = map.place(l.name);
        return { id: l.id, tier: 'clear' as const, name: l.name, zone: place?.zone ?? null, travel: null };
      }),
      people: presences.flatMap((p) => personOf(p, () => true)),
    };
  }

  const known = new Set(knownPlacesOf(db, memberId).flatMap((raw) => idOf(raw) ?? []));
  const here = presenceOf(db, memberId);
  const youId = here && here.gameId === gameId && here.locationId !== ASTRAL_PLANE ? idOf(here.locationId) : null;
  const linked = new Set(locations.find((l) => l.id === youId)?.connects ?? []);
  const sheet = travelSheetOf(db, assets, gameId, memberId, now);
  const destinations = new Map((sheet?.zones ?? []).flatMap((z) => z.destinations).map((d) => [d.name, d]));
  const names = namesVisibleTo(db, memberId);

  const places = locations.flatMap((l): MapView['places'] => {
    const place = map.place(l.name);
    const isKnown = known.has(l.id);
    if (place?.tags.includes(PLACE_TAG.rift) && !isKnown) return [];
    const tier = isKnown ? ('clear' as const) : linked.has(l.id) ? ('faint' as const) : ('fog' as const);
    if (tier === 'fog') return [{ id: l.id, tier, name: null, zone: null, travel: null }];
    return [{ id: l.id, tier, name: l.name, zone: place?.zone ?? null, travel: destinations.get(l.name) ?? null }];
  });
  return {
    ...base,
    you: youId === null ? null : { placeId: youId },
    places,
    people: youId === null ? [] : presences.filter((p) => p.placeId === youId && p.p.memberId !== memberId).flatMap((p) => personOf(p, (id) => names.has(id))),
  };
}
