// ISK-158: the GM console's map tab: everything + everyone, no travel buttons, 'ดูแบบผู้เล่น' (view as one player, with fog).
import type { MapView } from '@isekai/protocol';
import { CONTRACT_FIXTURES } from '@isekai/protocol/contract';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GmConsole } from '../src/GmConsole.tsx';
import { installMock, MOCK_TOKEN, mockBaseUrl } from '../src/mock/install.ts';

const F = CONTRACT_FIXTURES.MapView as readonly MapView[];
const GM = F[2]!;
let uninstall: () => void;
let cell = 0;
let mapUrls: string[] = [];

beforeEach(() => {
  mapUrls = [];
  uninstall = installMock({ timeScale: 0.01, latencyMs: 0 });
});
afterEach(() => {
  cleanup();
  uninstall();
  vi.restoreAllMocks();
});

async function openMap(mapBody?: (url: string) => MapView | undefined) {
  const real = globalThis.fetch;
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = String(input instanceof Request ? input.url : input);
    if (url.includes('/api/game/map')) {
      mapUrls.push(url);
      const body = mapBody?.(url);
      if (body) return new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
    }
    return real(input, init);
  });
  render(<GmConsole apiBaseUrl={mockBaseUrl('map-gm', `g${++cell}`)} token={MOCK_TOKEN} refreshKey="1" />);
  fireEvent.click(await screen.findByRole('tab', { name: 'แผนที่' }));
  return screen.findByRole('button', { name: GM.places[0]!.name! });
}

describe('ISK-158', () => {
  it('ISK-158_C1_gm_sees_everything', async () => {
    await openMap();
    const pinned = GM.places.filter((p) => p.id !== 'astral-rift');
    for (const p of pinned) expect(screen.getByRole('button', { name: p.name! })).toBeTruthy();
    expect(document.querySelector('.citymap__pin--fog')).toBeNull();
    const pin = screen.getByRole('button', { name: 'น้ำพุกลางเมือง' }).closest<HTMLElement>('[data-pin]')!;
    for (const m of GM.people.filter((x) => x.placeId === 'fountain')) expect(within(pin).getByAltText(m.name!)).toBeTruthy();
    const list = screen.getByRole('list', { name: 'ที่ไม่มีหมุด' });
    expect(within(list).getByRole('button', { name: /มิติพิศวง/ })).toBeTruthy();
    expect(document.querySelector('[data-pin="astral-rift"]')).toBeNull();
  });

  it('ISK-158_C2_no_travel_on_card', async () => {
    const pin = await openMap();
    fireEvent.click(pin);
    const card = screen.getByRole('dialog', { name: 'น้ำพุกลางเมือง' });
    expect(within(card).queryByRole('button', { name: /เดินทาง|แทรกซึม|คุย/ })).toBeNull();
  });

  it('ISK-158_C3_view_as_player', async () => {
    await openMap();
    const select = screen.getByRole('combobox', { name: 'ดูแบบผู้เล่น' });
    expect(within(select).getAllByRole('option').map((o) => o.textContent)).toEqual(['มุม GM', ...GM.people.map((m) => m.name)]);
    expect(mapUrls).toHaveLength(1);
    expect(mapUrls[0]).not.toContain('as=');
    const first = GM.people[0]!;
    const asView: MapView = { ...F[3]!, viewingAs: { memberId: first.ref, name: first.name! }, places: [{ id: 'fountain', tier: 'clear', name: 'น้ำพุกลางเมือง', zone: 'โซนใจกลางเมือง', travel: null }, { id: 'forest', tier: 'fog', name: null, zone: null, travel: null }] };
    mapUrls = [];
    vi.mocked(globalThis.fetch).mockImplementation(async (input) => {
      mapUrls.push(String(input instanceof Request ? input.url : input));
      return new Response(JSON.stringify(mapUrls.at(-1)!.includes('as=') ? asView : GM), { status: 200, headers: { 'content-type': 'application/json' } });
    });
    fireEvent.change(select, { target: { value: first.ref } });
    const bar = await screen.findByText(`กำลังดูแบบ ${first.name}`);
    expect(bar).toBeTruthy();
    expect(mapUrls).toHaveLength(1);
    expect(mapUrls[0]).toContain(`as=${encodeURIComponent(first.ref)}`);
    await waitFor(() => expect(document.querySelector('[data-pin="forest"]')).toBeTruthy());
    expect(document.querySelector('[data-pin="forest"]')!.textContent).toBe('');
    mapUrls = [];
    fireEvent.click(screen.getByRole('button', { name: 'กลับมุม GM' }));
    await waitFor(() => expect(screen.queryByText(`กำลังดูแบบ ${first.name}`)).toBeNull());
    await waitFor(() => expect(mapUrls).toHaveLength(1));
    expect(mapUrls[0]).not.toContain('as=');
  });

  it('ISK-158_C4_night_image', async () => {
    await openMap(() => ({ ...GM, timeOfDay: 'night' }));
    expect(screen.getByRole('img', { name: /แผนที่/ }).getAttribute('src')).toContain('map-city-night');
  });
});
