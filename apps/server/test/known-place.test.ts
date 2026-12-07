import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { migrationsFolder, openDatabase, type OpenedDatabase } from '../src/db/client.ts';
import { deleteGame } from '../src/game/service.ts';
import { ASTRAL_PLANE, knownPlacesOf, moveCharacter, placeCharacter, placeUnplacedCharacters } from '../src/visibility/store.ts';
import { makeTempDir } from './helpers.ts';

/** ISK-153: the places each character has reached (spawn included), kept per member for the map fog. */

const FOUNTAIN = 'น้ำพุกลางเมือง';
const INN = 'โรงเตี๊ยมและกิลด์นักเดินทาง';
const CLINIC = 'สถานพยาบาลกลาง';

describe('ISK-153 known_place', () => {
  let dir = '';
  let cleanup = () => {};
  let opened: OpenedDatabase;

  const addGame = (id: string) => opened.sqlite.prepare('insert into game (id, invite_code, created_at) values (?, ?, ?)').run(id, `CODE-${id}`, 1);
  const addMember = (id: string, gameId: string, withCharacter = true) => {
    opened.sqlite
      .prepare('insert into member (id, game_id, name, name_key, pin_hash, created_at) values (?, ?, ?, ?, ?, ?)')
      .run(id, gameId, id, id, 'hash', 1);
    if (withCharacter) opened.sqlite.prepare('insert into character (member_id, created_at) values (?, ?)').run(id, 1);
  };
  const rows = (gameId?: string) =>
    (gameId === undefined
      ? opened.sqlite.prepare('select count(*) as n from known_place').get()
      : opened.sqlite.prepare('select count(*) as n from known_place where game_id = ?').get(gameId)) as { n: number };

  beforeEach(() => {
    ({ dir, cleanup } = makeTempDir());
    opened = openDatabase(join(dir, 'isekai.sqlite'));
    addGame('g1');
    addMember('a', 'g1');
    addMember('b', 'g1');
  });
  afterEach(() => {
    if (opened.sqlite.open) opened.sqlite.close();
    cleanup();
  });

  it('ISK-153_C1_place_move_no_duplicate', () => {
    placeCharacter(opened.db, 'g1', 'a', FOUNTAIN, 1);
    expect(knownPlacesOf(opened.db, 'a')).toEqual([FOUNTAIN]);
    expect(moveCharacter(opened.db, 'a', INN, 2)).toBe(true);
    expect(knownPlacesOf(opened.db, 'a')).toEqual([FOUNTAIN, INN]);
    expect(moveCharacter(opened.db, 'a', FOUNTAIN, 3)).toBe(true);
    expect(knownPlacesOf(opened.db, 'a')).toEqual([FOUNTAIN, INN]);
    expect(rows().n).toBe(2);
  });

  it('ISK-153_C2_unplaced_and_astral', () => {
    expect(moveCharacter(opened.db, 'a', INN, 1)).toBe(false);
    expect(knownPlacesOf(opened.db, 'a')).toEqual([]);
    placeCharacter(opened.db, 'g1', 'a', FOUNTAIN, 2);
    expect(moveCharacter(opened.db, 'a', ASTRAL_PLANE, 3)).toBe(true);
    expect(knownPlacesOf(opened.db, 'a')).toEqual([FOUNTAIN]);
    expect(knownPlacesOf(opened.db, 'a')).not.toContain('~astral');
  });

  it('ISK-153_C3_per_character', () => {
    placeCharacter(opened.db, 'g1', 'a', FOUNTAIN, 1);
    placeCharacter(opened.db, 'g1', 'b', FOUNTAIN, 1);
    moveCharacter(opened.db, 'a', INN, 2);
    expect(knownPlacesOf(opened.db, 'a')).toContain(INN);
    expect(knownPlacesOf(opened.db, 'b')).not.toContain(INN);
    expect(knownPlacesOf(opened.db, 'b')).toEqual([FOUNTAIN]);
  });

  it('ISK-153_C4_migration_backfill', () => {
    opened.sqlite.close();
    const journal = JSON.parse(readFileSync(join(migrationsFolder, 'meta', '_journal.json'), 'utf8')) as { entries: { tag: string }[] };
    const at = journal.entries.findIndex((e) => e.tag.endsWith('_known_place'));
    expect(at).toBeGreaterThan(0);
    const partial = join(dir, 'drizzle-partial');
    mkdirSync(join(partial, 'meta'), { recursive: true });
    const before = journal.entries.slice(0, at);
    for (const e of before) copyFileSync(join(migrationsFolder, `${e.tag}.sql`), join(partial, `${e.tag}.sql`));
    writeFileSync(join(partial, 'meta', '_journal.json'), JSON.stringify({ ...journal, entries: before }));

    const sqlite = new Database(join(dir, 'old.sqlite'));
    try {
      migrate(drizzle(sqlite), { migrationsFolder: partial });
      sqlite.prepare('insert into game (id, invite_code, created_at) values (?, ?, ?)').run('g1', 'ABC123', 1);
      for (const id of ['a', 'b'])
        sqlite.prepare('insert into member (id, game_id, name, name_key, pin_hash, created_at) values (?, ?, ?, ?, ?, ?)').run(id, 'g1', id, id, 'hash', 2);
      const insert = sqlite.prepare(
        'insert into character_presence (member_id, game_id, ref, location_id, spawn_location_id, updated_at) values (?, ?, ?, ?, ?, ?)',
      );
      insert.run('a', 'g1', 'ref-a', INN, FOUNTAIN, 5);
      insert.run('b', 'g1', 'ref-b', ASTRAL_PLANE, 'ป่า', 6);
      const presence = () => sqlite.prepare('select * from character_presence order by member_id').all();
      const old = presence();

      migrate(drizzle(sqlite), { migrationsFolder });
      const known = (m: string) =>
        (sqlite.prepare('select location_id as l from known_place where member_id = ?').all(m) as { l: string }[]).map((r) => r.l).sort();
      expect(known('a')).toEqual([FOUNTAIN, INN].sort());
      expect(known('b')).toEqual(['ป่า']);
      expect(presence()).toEqual(old);
    } finally {
      sqlite.close();
    }
  });

  it('ISK-153_C5_replace_idempotent_and_clinic', () => {
    placeUnplacedCharacters(opened.db, 'g1', FOUNTAIN, 1);
    expect(rows().n).toBe(2);
    placeUnplacedCharacters(opened.db, 'g1', INN, 2);
    placeCharacter(opened.db, 'g1', 'a', INN, 2);
    expect(rows().n).toBe(2);
    expect(knownPlacesOf(opened.db, 'a')).toEqual([FOUNTAIN]);
    // crisis.ts applyCrisisLog carries the player to the clinic through moveCharacter
    moveCharacter(opened.db, 'a', CLINIC, 3);
    expect(knownPlacesOf(opened.db, 'a')).toContain(CLINIC);
  });

  it('ISK-153_C6_delete_game_cascades', () => {
    addGame('g2');
    addMember('c', 'g2');
    placeUnplacedCharacters(opened.db, 'g1', FOUNTAIN, 1);
    placeUnplacedCharacters(opened.db, 'g2', FOUNTAIN, 1);
    moveCharacter(opened.db, 'c', INN, 2);
    deleteGame(opened.db, 'g1', 3);
    expect(rows('g1').n).toBe(0);
    expect(rows('g2').n).toBe(2);
    expect(knownPlacesOf(opened.db, 'c')).toEqual([FOUNTAIN, INN]);
  });

  it('ISK-153_C7_rollback_tests_drop_known_place', () => {
    for (const file of ['rematch', 'lobby-ready', 'player-memory', 'isk-120-images'])
      expect(readFileSync(join(import.meta.dirname, `${file}.test.ts`), 'utf8'), file).toContain('drop table known_place');
  });
});
