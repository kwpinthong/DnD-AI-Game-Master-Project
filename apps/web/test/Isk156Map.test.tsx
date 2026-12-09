// ISK-156: the player's map on a desktop screen: day/night picture, pins, fog, place card, travel from the map.
import type { MapView } from '@isekai/protocol';
import { CONTRACT_FIXTURES } from '@isekai/protocol/contract';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { places } from '../src/assets/gen-v1-index.json';
import { installMock, MOCK_TOKEN, mockBaseUrl, mockRoom } from '../src/mock/install.ts';
import { CityMap } from '../src/play/map/CityMap.tsx';
import { PlayRoom } from '../src/PlayRoom.tsx';

const F = CONTRACT_FIXTURES.MapView as readonly MapView[];
const PINS = Object.fromEntries(places.map((p) => [p.id, p.mapPin]));
const INN = 'โรงเตี๊ยมและกิลด์นักเดินทาง';
const dest = (id: string, action: 'go' | 'infiltrate' | null, note: string | null = null) => ({ id, name: id, tags: [] as ('safe' | 'hazard')[], note, action });
const place = (id: string, name: string, travel: MapView['places'][number]['travel'], tier: 'clear' | 'faint' | 'fog' = 'clear') => ({ id, tier, name: tier === 'fog' ? null : name, zone: tier === 'fog' ? null : 'โซนทดสอบ', travel });
const view = (over: Partial<MapView>): MapView => ({ ...F[0]!, ...over });
const noop = () => {};

function show(v: MapView, pins: Record<string, { x: number; y: number }> = PINS, onMove: (to: string) => void = noop, onTalk: () => void = noop) {
  return render(<CityMap view={v} pins={pins} onMove={onMove} onTalk={onTalk} />);
}
const pinOf = (button: HTMLElement) => button.closest<HTMLElement>('[data-pin]')!;

afterEach(cleanup);

describe('ISK-156', () => {
  it('ISK-156_C1_base_image_by_time', () => {
    show(F[1]!);
    expect(screen.getByRole('img', { name: /แผนที่/ }).getAttribute('src')).toContain('map-city-night');
    cleanup();
    show(F[0]!);
    expect(screen.getByRole('img', { name: /แผนที่/ }).getAttribute('src')).toContain('map-city-day');
  });

  it('ISK-156_C2_pin_position_and_fog', () => {
    show(F[0]!);
    const style = pinOf(screen.getByRole('button', { name: INN })).style;
    // jsdom rounds the serialised percent to 4 decimals
    expect(style.left).toMatch(/%$/);
    expect(parseFloat(style.left)).toBeCloseTo((PINS.inn!.x / 1024) * 100, 3);
    expect(style.top).toMatch(/%$/);
    expect(parseFloat(style.top)).toBeCloseTo((PINS.inn!.y / 640) * 100, 3);
    // forest is fog: no button, nothing of it in the DOM
    expect(document.querySelector('[data-pin="forest"]')).toBeTruthy();
    expect(within(document.querySelector<HTMLElement>('[data-pin="forest"]')!).queryByRole('button')).toBeNull();
    expect(document.querySelector('[data-pin="forest"]')!.textContent).toBe('');
    expect(screen.queryByText('ป่า')).toBeNull();
  });

  it('ISK-156_C3_card_and_travel', () => {
    const v = view({
      places: [
        place('forest', 'ป่า', { ...dest('ป่า', 'go', 'ทางเดินมืด'), tags: ['hazard'] }),
        place('church-crypt', 'สุสานโบสถ์', dest('สุสานโบสถ์', 'infiltrate')),
        place('market', 'ย่านการค้า', dest('ย่านการค้า', null, 'ปิดอยู่ตอนนี้')),
      ],
      you: null,
      people: [],
    });
    const onMove = vi.fn();
    show(v, PINS, onMove);
    fireEvent.click(screen.getByRole('button', { name: 'ป่า' }));
    const card = screen.getByRole('dialog', { name: 'ป่า' });
    expect(within(card).getByRole('img', { name: 'ป่า' }).getAttribute('src')).toContain('place-cards/forest');
    expect(within(card).getByText('ทางเดินมืด')).toBeTruthy();
    expect(within(card).getByText('อันตราย')).toBeTruthy();
    fireEvent.click(within(card).getByRole('button', { name: 'เดินทาง' }));
    expect(onMove).toHaveBeenCalledTimes(1);
    expect(onMove).toHaveBeenCalledWith('ป่า');
    fireEvent.click(screen.getByRole('button', { name: 'สุสานโบสถ์' }));
    expect(within(screen.getByRole('dialog', { name: 'สุสานโบสถ์' })).getByRole('button', { name: 'แทรกซึม' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'ย่านการค้า' }));
    const closed = screen.getByRole('dialog', { name: 'ย่านการค้า' });
    expect(within(closed).queryByRole('button', { name: /เดินทาง|แทรกซึม/ })).toBeNull();
    expect(within(closed).getByText('ปิดอยู่ตอนนี้')).toBeTruthy();
  });

  it('ISK-156_C4_faint_and_no_card_file', () => {
    show(F[0]!);
    fireEvent.click(screen.getByRole('button', { name: 'โบสถ์' }));
    const card = screen.getByRole('dialog', { name: 'โบสถ์' });
    expect(within(card).queryByRole('img')).toBeNull();
    expect(within(card).getByRole('button', { name: 'เดินทาง' })).toBeTruthy();
    cleanup();
    const v = view({ you: null, people: [], places: [place('unknown-place', 'ที่ไม่รู้จัก', dest('ที่ไม่รู้จัก', 'go'))] });
    show(v, { ...PINS, 'unknown-place': { x: 100, y: 100 } });
    fireEvent.click(screen.getByRole('button', { name: 'ที่ไม่รู้จัก' }));
    const unknown = screen.getByRole('dialog', { name: 'ที่ไม่รู้จัก' });
    expect(within(unknown).queryByRole('img')?.getAttribute('src') ?? '').not.toContain('place-cards');
  });

  it('ISK-156_C5_places_without_pin', () => {
    const v = view({
      you: null,
      people: [],
      places: [place('secret-test', 'ที่ลับทดสอบ', dest('ที่ลับทดสอบ', 'go')), place('fog-test', '', null, 'fog'), place('inn', INN, dest(INN, 'go'))],
    });
    show(v);
    const list = screen.getByRole('list', { name: 'ที่ไม่มีหมุด' });
    expect(screen.getByRole('heading', { name: 'ที่ไม่มีหมุด' })).toBeTruthy();
    expect(within(list).getAllByRole('listitem')).toHaveLength(1);
    expect(document.querySelector('[data-pin="secret-test"]')).toBeNull();
    fireEvent.click(within(list).getByRole('button', { name: 'ที่ลับทดสอบ' }));
    expect(screen.getByRole('dialog', { name: 'ที่ลับทดสอบ' })).toBeTruthy();
    cleanup();
    show(view({ you: null, people: [], places: [place('inn', INN, dest(INN, 'go'))] }));
    expect(screen.queryByRole('heading', { name: 'ที่ไม่มีหมุด' })).toBeNull();
  });

  it('ISK-156_C6_people_and_talk', () => {
    const onTalk = vi.fn();
    const v = view({
      you: { placeId: 'fountain' },
      places: [place('fountain', 'น้ำพุกลางเมือง', null), place('inn', INN, dest(INN, 'go'))],
      people: [{ ref: 'b', name: 'บี', avatarId: 'avatar-05', placeId: 'fountain' }],
    });
    show(v, PINS, noop, onTalk);
    const here = pinOf(screen.getByRole('button', { name: 'น้ำพุกลางเมือง' }));
    expect(within(here).getByAltText('บี')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'น้ำพุกลางเมือง' }));
    fireEvent.click(within(screen.getByRole('dialog', { name: 'น้ำพุกลางเมือง' })).getByRole('button', { name: 'คุย' }));
    expect(onTalk).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: INN }));
    expect(within(screen.getByRole('dialog', { name: INN })).queryByRole('button', { name: 'คุย' })).toBeNull();
  });
});

// --- PlayRoom ---
const forestView: MapView = view({ you: { placeId: 'fountain' }, places: [place('fountain', 'น้ำพุกลางเมือง', null), place('forest', 'ป่า', dest('ป่า', 'go'))], people: [] });
let uninstall: () => void;
let cell = 0;
let mapCalls = 0;
beforeEach(() => {
  localStorage.clear();
  mapCalls = 0;
  uninstall = installMock({ timeScale: 0.01, latencyMs: 0 });
});
afterEach(() => {
  uninstall();
  vi.restoreAllMocks();
});
function playRoom(scenario: string, mapBody?: MapView) {
  const baseUrl = mockBaseUrl(scenario, `m${++cell}`);
  const real = globalThis.fetch;
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    if (String(input instanceof Request ? input.url : input).includes('/api/game/map')) {
      mapCalls++;
      if (mapBody) return new Response(JSON.stringify(mapBody), { status: 200, headers: { 'content-type': 'application/json' } });
    }
    return real(input, init);
  });
  render(<PlayRoom apiBaseUrl={baseUrl} token={MOCK_TOKEN} onBack={noop} onGameList={noop} onNeedCharacter={noop} onSessionLost={noop} />);
  return baseUrl;
}

describe('ISK-156 PlayRoom', () => {
  it('ISK-156_C7_play_room_map', async () => {
    const baseUrl = playRoom('map-player-night', forestView);
    const receive = vi.spyOn(mockRoom(baseUrl), 'receive');
    fireEvent.click(await screen.findByRole('button', { name: 'แผนที่' }));
    const map = await screen.findByRole('dialog', { name: 'แผนที่' });
    fireEvent.click(await within(map).findByRole('button', { name: 'ป่า' }));
    fireEvent.click(within(await screen.findByRole('dialog', { name: 'ป่า' })).getByRole('button', { name: 'เดินทาง' }));
    await waitFor(() => expect(receive).toHaveBeenCalledWith(expect.anything(), { type: 'move', to: 'ป่า' }));
  });

  it('ISK-156_C7_loading', async () => {
    playRoom('map-loading');
    fireEvent.click(await screen.findByRole('button', { name: 'แผนที่' }));
    const map = await screen.findByRole('dialog', { name: 'แผนที่' });
    expect(within(map).getByRole('status')).toBeTruthy();
  });

  it('ISK-156_C7_error_retry', async () => {
    playRoom('map-error');
    fireEvent.click(await screen.findByRole('button', { name: 'แผนที่' }));
    const map = await screen.findByRole('dialog', { name: 'แผนที่' });
    const retry = await within(map).findByRole('button', { name: /ลองใหม่/ });
    expect(within(map).getByRole('alert')).toBeTruthy();
    expect(mapCalls).toBe(1);
    fireEvent.click(retry);
    await waitFor(() => expect(mapCalls).toBe(2));
    await within(map).findByRole('alert');
    expect(mapCalls).toBe(2);
  });
});

// C8: recorded before the task (a clean build of the previous commit): 3 occurrences in dist, no such file name.
const ASTRAL_BEFORE = 3;
describe('ISK-156 bundle', () => {
  it('ISK-156_C8_no_astral_rift_in_bundle', () => {
    const dist = join(dirname(fileURLToPath(import.meta.url)), '..', 'dist');
    const files = (dir: string): string[] => readdirSync(dir).flatMap((f) => (statSync(join(dir, f)).isDirectory() ? files(join(dir, f)) : [join(dir, f)]));
    const all = files(dist);
    expect(all.filter((f) => f.includes('astral-rift'))).toEqual([]);
    const count = all.filter((f) => /\.(js|css|html)$/.test(f)).reduce((n, f) => n + (readFileSync(f, 'utf8').match(/astral-rift/g)?.length ?? 0), 0);
    expect(count).toBeLessThanOrEqual(ASTRAL_BEFORE);
  });
});
