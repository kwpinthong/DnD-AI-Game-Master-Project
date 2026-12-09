// ISK-159: the map in the play room follows the room: reload on a new phase / place while open, never while closed.
import type { MapView } from '@isekai/protocol';
import { CONTRACT_FIXTURES } from '@isekai/protocol/contract';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { installMock, MOCK_TOKEN, mockBaseUrl, mockRoom } from '../src/mock/install.ts';
import { PlayRoom } from '../src/PlayRoom.tsx';

const F = CONTRACT_FIXTURES.MapView as readonly MapView[];
const noop = () => {};
let uninstall: () => void;
let cell = 0;
let mapCalls = 0;

beforeEach(() => {
  localStorage.clear();
  mapCalls = 0;
  uninstall = installMock({ timeScale: 0.01, latencyMs: 0 });
});
afterEach(() => {
  cleanup();
  uninstall();
  vi.restoreAllMocks();
});

/** The first map answer is day (F[0]), every later one night (F[1]): what the server says once the phase moved on. */
function playRoom(scenario: string) {
  const baseUrl = mockBaseUrl(scenario, `l${++cell}`);
  const real = globalThis.fetch;
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    if (String(input instanceof Request ? input.url : input).includes('/api/game/map')) {
      mapCalls++;
      if (scenario !== 'map-error') return new Response(JSON.stringify(F[mapCalls === 1 ? 0 : 1]), { status: 200, headers: { 'content-type': 'application/json' } });
    }
    return real(input, init);
  });
  render(<PlayRoom apiBaseUrl={baseUrl} token={MOCK_TOKEN} onBack={noop} onGameList={noop} onNeedCharacter={noop} onSessionLost={noop} />);
  return baseUrl;
}
const mapImage = (map: HTMLElement) => within(map).getByRole('img', { name: /แผนที่/ }).getAttribute('src');

describe('ISK-159', () => {
  it('ISK159_C2_reload_on_phase', async () => {
    const baseUrl = playRoom('map-player-day');
    fireEvent.click(await screen.findByRole('button', { name: 'แผนที่' }));
    const map = await screen.findByRole('dialog', { name: 'แผนที่' });
    await waitFor(() => expect(mapImage(map)).toContain('map-city-day'));
    expect(mapCalls).toBe(1);
    // SOLARION turn 1 -> 2 (same phase: no reload) -> HESPERION
    mockRoom(baseUrl).nextTurn();
    await screen.findAllByText(/เทิร์น 2\/2/);
    expect(mapCalls).toBe(1);
    mockRoom(baseUrl).nextTurn();
    await waitFor(() => expect(mapImage(map)).toContain('map-city-night'));
    expect(mapCalls).toBe(2);
  });

  it('ISK159_C2_closed_no_reload', async () => {
    const baseUrl = playRoom('map-player-day');
    await screen.findByRole('button', { name: 'แผนที่' });
    mockRoom(baseUrl).nextTurn();
    await screen.findAllByText(/เทิร์น 2\/2/);
    mockRoom(baseUrl).nextTurn();
    await screen.findAllByText(/HESPERION/);
    expect(mapCalls).toBe(0);
  });

  it('ISK159_C5_map_500_room_still_works', async () => {
    playRoom('map-error');
    fireEvent.click(await screen.findByRole('button', { name: 'แผนที่' }));
    const map = await screen.findByRole('dialog', { name: 'แผนที่' });
    await within(map).findByRole('alert');
    const boxes = screen.getAllByRole('textbox').filter((el) => !map.contains(el));
    expect(boxes.length).toBeGreaterThan(0);
    for (const box of boxes) expect((box as HTMLTextAreaElement).disabled).toBe(false);
  });
});
