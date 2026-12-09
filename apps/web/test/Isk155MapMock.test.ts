// ISK-155: the mock answers GET /api/game/map for every map state, so the map screen can be built without a backend.
import { MapView } from '@isekai/protocol';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { installMock, mockBaseUrl } from '../src/mock/install.ts';
import { scenarioById } from '../src/mock/scenarios.ts';

const DIST = join(dirname(fileURLToPath(import.meta.url)), '..', 'dist', 'assets');
let uninstall: () => void;
beforeEach(() => {
  uninstall = installMock({ timeScale: 0.01, latencyMs: 0 });
});
afterEach(() => uninstall());

let cell = 0;
const get = (scenario: string, query = '') => fetch(`${mockBaseUrl(scenario, `m${++cell}`)}/api/game/map${query}`);

describe('ISK-155', () => {
  it('ISK-155_C1_player_night_and_new', async () => {
    const night = MapView.parse(await (await get('map-player-night')).json());
    expect(night.timeOfDay).toBe('night');
    const day = MapView.parse(await (await get('map-player-day')).json());
    expect(day.timeOfDay).toBe('day');
    const fresh = MapView.parse(await (await get('map-player-new')).json());
    expect(fresh.viewer).toBe('player');
    expect(fresh.places.filter((p) => p.tier === 'clear')).toHaveLength(1);
  });

  it('ISK-155_C2_gm_as_forbidden_error_loading', async () => {
    const gm = MapView.parse(await (await get('map-gm')).json());
    expect([gm.viewer, gm.viewingAs]).toEqual(['gm', null]);
    const as = MapView.parse(await (await get('map-gm', '?as=m-kai')).json());
    expect([as.viewer, as.viewingAs?.memberId]).toEqual(['gm', 'm-kai']);
    expect((await get('map-player-day', '?as=m-kai')).status).toBe(403);
    expect((await get('map-error')).status).toBe(500);
    expect(scenarioById('map-loading').http['GET /api/game/map']).toEqual({ pending: true });
    let settled = false;
    void get('map-loading').then(() => (settled = true), () => (settled = true));
    await new Promise((r) => setTimeout(r, 50));
    expect(settled).toBe(false);
  });

  // Needs a built dist/ (`pnpm build` also runs check-bundle.ts); without one there is nothing to inspect.
  it.skipIf(!existsSync(DIST))('ISK-155_C3_no_map_fixture_in_prod_bundle', () => {
    const dist = DIST;
    const js = readdirSync(dist).filter((f) => f.endsWith('.js'));
    for (const f of js) expect(readFileSync(join(dist, f), 'utf8')).not.toContain('map-player-new');
  });
});
