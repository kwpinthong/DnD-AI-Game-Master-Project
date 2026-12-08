import { describe, expect, it } from 'vitest';
import { parseListing, pickDownloads } from '../src/backup/pull-cli.ts';

/** `db:pull`: which files of the Railway volume get copied to this computer. */

const listing = `total 71472
-rw-r--r-- 1 0 0 2105344 Dec  7 10:58 gameend-finale-291f18e0-5b03-40ed-836e-0aafec0a1015-20261207T105827598Z.sqlite
-rw-r--r-- 1 0 0   32768 Dec  7 10:58 gameend-finale-291f18e0-5b03-40ed-836e-0aafec0a1015-20261207T105827598Z.sqlite.tmp-shm
-rw-r--r-- 1 0 0       0 Dec  7 10:58 gameend-finale-291f18e0-5b03-40ed-836e-0aafec0a1015-20261207T105827598Z.sqlite.tmp-wal
-rw-r--r-- 1 0 0 2088960 Dec  7 04:23 isekai-20261207T042311973Z.sqlite
-rw-r--r-- 1 0 0 2113536 Dec  7 22:06 isekai-20261207T220629935Z.sqlite
-rw-r--r-- 1 0 0 2113536 Dec  7 22:06 isekai-20261207T220629935Z.sqlite.tmp
drwxr-xr-x 2 0 0    4096 Dec  7 22:06 isekai-dir.sqlite
-rw-r--r-- 1 0 0      10 Dec  7 22:06 notes.txt`;

describe('db:pull', () => {
  it('lists only finished backup files with their sizes', () => {
    expect(parseListing(listing)).toEqual([
      { name: 'gameend-finale-291f18e0-5b03-40ed-836e-0aafec0a1015-20261207T105827598Z.sqlite', size: 2105344 },
      { name: 'isekai-20261207T042311973Z.sqlite', size: 2088960 },
      { name: 'isekai-20261207T220629935Z.sqlite', size: 2113536 },
    ]);
  });

  it('picks the newest `keep` rotation files and every end-of-game file not here yet', () => {
    const remote = [
      { name: 'isekai-20261201T000000000Z.sqlite', size: 1 },
      { name: 'isekai-20261203T000000000Z.sqlite', size: 1 },
      { name: 'isekai-20261202T000000000Z.sqlite', size: 1 },
      { name: 'gameend-finale-a-20261101T000000000Z.sqlite', size: 1 },
      { name: 'gameend-game_over-b-20261102T000000000Z.sqlite', size: 1 },
    ];
    const have = (name: string) => name === 'isekai-20261203T000000000Z.sqlite' || name.startsWith('gameend-finale-a');
    expect(pickDownloads(remote, have, 2).map((f) => f.name)).toEqual(['isekai-20261202T000000000Z.sqlite', 'gameend-game_over-b-20261102T000000000Z.sqlite']);
  });
});
