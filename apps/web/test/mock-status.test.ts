import { CharacterResponse, ImageUploadResponse } from '@isekai/protocol';
import { describe, expect, it } from 'vitest';
import { mockHttp } from '../src/mock/http.ts';
import { scenarioById } from '../src/mock/scenarios.ts';

// ISK-118 C7: the status scenario of the mock and the mock image upload.

describe('ISK-118 mock', () => {
  it('ISK-118_C7_mock: the statuses scenario parses as a CharacterView (1 buff, 2 debuffs, one upload icon) and the image upload answers {id}', () => {
    const scenario = scenarioById('statuses');
    const reply = mockHttp(scenario, { method: 'GET', path: '/api/game/character' });
    if (!('status' in reply)) return expect.fail('expected a reply');
    const { statuses } = CharacterResponse.parse(reply.body).character!;
    expect(statuses.filter((s) => s.kind === 'buff')).toHaveLength(1);
    expect(statuses.filter((s) => s.kind === 'debuff')).toHaveLength(2);
    expect(statuses.filter((s) => s.icon.kind === 'upload')).toHaveLength(1);

    const up = mockHttp(scenarioById('normal'), { method: 'POST', path: '/api/admin/images' });
    if (!('status' in up)) return expect.fail('expected a reply');
    expect(up.status).toBeLessThan(300);
    expect(ImageUploadResponse.parse(up.body).id).toMatch(/^[0-9a-f]{64}$/);
  });
});
