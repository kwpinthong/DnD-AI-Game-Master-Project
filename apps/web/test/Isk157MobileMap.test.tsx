// @vitest-environment jsdom
import type { MapView } from '@isekai/protocol';
import { CONTRACT_FIXTURES } from '@isekai/protocol/contract';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { installMock, MOCK_TOKEN, mockBaseUrl } from '../src/mock/install.ts';
import { CityMap } from '../src/play/map/CityMap.tsx';
import { PlayRoom } from '../src/PlayRoom.tsx';

const F = CONTRACT_FIXTURES.MapView as readonly MapView[];
const INN = 'โรงเตี๊ยมและกิลด์นักเดินทาง';
const ZONE = 'โซนใจกลางเมือง (Central Zone)';
const noop = () => {};
const dest = (id: string) => ({ id, name: id, tags: [] as ('safe' | 'hazard')[], note: null, action: 'go' as const });
const listView: MapView = {
  ...F[0]!,
  places: [
    { id: 'fountain', tier: 'clear', name: 'น้ำพุกลางเมือง', zone: ZONE, travel: null },
    { id: 'inn', tier: 'clear', name: INN, zone: ZONE, travel: dest(INN) },
    { id: 'temple', tier: 'faint', name: 'โบสถ์', zone: 'โซนวัด (Temple Zone)', travel: dest('โบสถ์') },
    { id: 'forest', tier: 'clear', name: 'ป่า', zone: 'โซนชานเมือง (Outskirts)', travel: dest('ป่า') },
    { id: 'cave', tier: 'fog', name: null, zone: null, travel: null },
  ],
};

let uninstall: () => void;
let cell = 0;
beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: true, media: query, addEventListener: noop, removeEventListener: noop, addListener: noop, removeListener: noop, onchange: null, dispatchEvent: () => false }));
  uninstall = installMock({ timeScale: 0.01, latencyMs: 0 });
});
afterEach(() => {
  cleanup();
  uninstall();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function playRoom(mapBody: MapView) {
  const real = globalThis.fetch;
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    if (String(input instanceof Request ? input.url : input).includes('/api/game/map')) return new Response(JSON.stringify(mapBody), { status: 200, headers: { 'content-type': 'application/json' } });
    return real(input, init);
  });
  render(<PlayRoom apiBaseUrl={mockBaseUrl('map-player-day', `k${++cell}`)} token={MOCK_TOKEN} onBack={noop} onGameList={noop} onNeedCharacter={noop} onSessionLost={noop} />);
}

describe('ISK-157', () => {
  it('ISK-157_C1_map_tab_in_phone_tabs', async () => {
    playRoom(F[0]!);
    // ISK-178: the tabs moved into the ☰ menu
    fireEvent.click(await screen.findByRole('button', { name: 'เมนู' }));
    const nav = await screen.findByRole('navigation', { name: 'เมนู' });
    for (const name of ['สถานที่', 'กระเป๋า', 'คนรอบตัว', 'แผนที่']) expect(within(nav).getByRole('button', { name })).toBeTruthy();
    fireEvent.click(within(nav).getByRole('button', { name: 'แผนที่' }));
    const map = await screen.findByRole('dialog', { name: 'แผนที่' });
    expect(await within(map).findByRole('img', { name: /แผนที่เมือง/ })).toBeTruthy();
  });

  it('ISK-157_C2_pin_opens_sheet_esc_returns_focus', async () => {
    playRoom(F[0]!);
    fireEvent.click(await screen.findByRole('button', { name: 'เมนู' }));
    fireEvent.click(await screen.findByRole('button', { name: 'แผนที่' }));
    const map = await screen.findByRole('dialog', { name: 'แผนที่' });
    const pin = await within(map).findByRole('button', { name: INN });
    fireEvent.click(pin);
    const sheet = await screen.findByRole('dialog', { name: INN });
    expect(within(sheet).getByRole('button', { name: 'เดินทาง' })).toBeTruthy();
    fireEvent.keyDown(document, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog', { name: INN })).toBeNull());
    expect(document.activeElement).toBe(pin);
  });

  it('ISK-157_C3_list_grouped_by_zone', () => {
    render(<CityMap view={listView} onMove={noop} onTalk={noop} />);
    fireEvent.click(screen.getByRole('button', { name: 'รายการ' }));
    const heads = screen.getAllByRole('heading', { level: 4 }).map((h) => h.textContent);
    expect(heads).toEqual([ZONE, 'โซนวัด (Temple Zone)', 'โซนชานเมือง (Outskirts)']);
    const rows = document.querySelectorAll('.citymap__row');
    expect(rows.length).toBe(listView.places.filter((p) => p.tier !== 'fog').length);
    fireEvent.click(screen.getByRole('button', { name: 'ป่า' }));
    expect(screen.getByRole('dialog', { name: 'ป่า' })).toBeTruthy();
  });

  it('ISK-157_C4_zoom_levels', () => {
    render(<CityMap view={F[0]!} onMove={noop} onTalk={noop} />);
    const stage = () => document.querySelector<HTMLElement>('[data-zoom]')!;
    const plus = screen.getByRole('button', { name: 'ซูมเข้า' });
    const minus = screen.getByRole('button', { name: 'ซูมออก' });
    expect(stage().dataset.zoom).toBe('1');
    expect((minus as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(plus);
    expect(stage().dataset.zoom).toBe('2');
    expect((plus as HTMLButtonElement).disabled).toBe(true);
    expect((minus as HTMLButtonElement).disabled).toBe(false);
  });
});
