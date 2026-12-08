// ISK-143: the Play room on a phone (390, mockups P2 / M1 / M2): the skill sheet, the status detail sheet, the shared BottomSheet,
// and the scene sheet that must show the new place (and let [เดินทาง] / [คุย] be seen).
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { installMock, mockBaseUrl, mockRoom, MOCK_TOKEN } from '../src/mock/install.ts';
import { PlayRoom } from '../src/PlayRoom.tsx';
import { placeArt } from '../src/play/place-art.ts';
import { COMPACT_QUERY } from '../src/play/chat/useCompact.ts';
import { BottomSheet } from '../src/ui/BottomSheet.tsx';

const noop = () => {};
let uninstall: () => void;
let cell = 0;

beforeEach(() => {
  localStorage.clear();
  uninstall = installMock({ timeScale: 0.01, latencyMs: 0 });
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: query === COMPACT_QUERY, addEventListener: noop, removeEventListener: noop }));
});
afterEach(() => {
  cleanup();
  uninstall();
  vi.unstubAllGlobals();
  window.history.replaceState(null, '');
});

const skill = (name: string) => ({ id: `s-${name}`, name, rank: 'B', alignment: 'Neutral', category: 'Perception', triggerType: 'Active', dailyLimit: 2, usesLeftToday: 1, description: `${name} ช่วยให้ผ่านด่านได้`, icon: { kind: 'builtin', name: 'fx-active' } });

/** The player's skills come from this stub (the default fixture has one called Glare of Truth). */
function withSkills(names: string[]) {
  const real = globalThis.fetch;
  vi.stubGlobal('fetch', (input: RequestInfo | URL, init?: RequestInit) => {
    if (String(input).includes('/api/game/inventory')) {
      return Promise.resolve(new Response(JSON.stringify({ inventory: { skills: names.map(skill), items: [], discoveries: [] } }), { status: 200, headers: { 'content-type': 'application/json' } }));
    }
    return real(input, init);
  });
}

function playRoom(scenario: string) {
  const url = mockBaseUrl(scenario, `k${++cell}`);
  render(<PlayRoom apiBaseUrl={url} token={MOCK_TOKEN} onBack={noop} onGameList={noop} onNeedCharacter={noop} onSessionLost={noop} />);
  return url;
}

describe('ISK-143', () => {
  it('ISK-143_C1_skill_sheet_pick_use', async () => {
    withSkills(['The First Light', 'Ward of Light']);
    playRoom('normal');
    fireEvent.click(await screen.findByRole('button', { name: 'สกิล' }));
    const sheet = await screen.findByRole('dialog', { name: 'สกิลของเจ้า' });
    expect(sheet.getAttribute('aria-modal')).toBe('true');
    for (const name of ['The First Light', 'Ward of Light']) {
      const btn = within(sheet).getByRole('button', { name });
      expect(btn.querySelector('img, svg, [role="img"]')).toBeTruthy();
      expect(btn.textContent).toContain(name);
    }
    expect(within(sheet).queryByRole('button', { name: /^ใช้ / })).toBeNull();
    fireEvent.click(within(sheet).getByRole('button', { name: 'The First Light' }));
    expect(within(sheet).getByText('The First Light ช่วยให้ผ่านด่านได้')).toBeTruthy();
    fireEvent.click(within(sheet).getByRole('button', { name: 'ใช้ The First Light' }));
    expect((screen.getByLabelText('พิมพ์สิ่งที่จะทำ') as HTMLInputElement).value).toContain('The First Light');
    expect(screen.queryByRole('dialog', { name: 'สกิลของเจ้า' })).toBeNull();
  });

  it('ISK-143_C2_sheet_esc_backdrop_focus', async () => {
    withSkills(['The First Light']);
    playRoom('normal');
    const opener = await screen.findByRole('button', { name: 'สกิล' });
    opener.focus();
    fireEvent.click(opener);
    await screen.findByRole('dialog', { name: 'สกิลของเจ้า' });
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: 'สกิลของเจ้า' })).toBeNull();
    expect(document.activeElement).toBe(opener);
    fireEvent.click(opener);
    await screen.findByRole('dialog', { name: 'สกิลของเจ้า' });
    fireEvent.click(document.querySelector('.bsheet__backdrop')!);
    expect(screen.queryByRole('dialog', { name: 'สกิลของเจ้า' })).toBeNull();

    // the component alone: the close button, Esc and the backdrop each call onClose once
    const onClose = vi.fn();
    render(
      <BottomSheet open onClose={onClose} label="ทดสอบ">
        <p>เนื้อหา</p>
      </BottomSheet>,
    );
    const dialog = screen.getByRole('dialog', { name: 'ทดสอบ' });
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    fireEvent.click(within(dialog).getByRole('button', { name: 'ปิด' }));
    expect(onClose).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(2);
    const backdrops = document.querySelectorAll('.bsheet__backdrop');
    fireEvent.click(backdrops[backdrops.length - 1]!);
    expect(onClose).toHaveBeenCalledTimes(3);
  });

  it('ISK-143_C3_status_detail_sheet', async () => {
    playRoom('statuses');
    fireEvent.click(await screen.findByRole('button', { name: 'ตัวฉัน' }));
    const chip = await within(await screen.findByRole('list', { name: 'สถานะ' })).findByRole('button', { name: 'หวาดกลัว' });
    fireEvent.click(chip);
    const sheet = await screen.findByRole('dialog', { name: 'หวาดกลัว' });
    expect(within(sheet).getByRole('heading', { name: 'หวาดกลัว' })).toBeTruthy();
    expect(sheet.querySelector('img, svg, [role="img"]')).toBeTruthy();
    expect(within(sheet).getByText('ใจสั่น ทำอะไรก็พลาดง่ายขึ้น')).toBeTruthy();
    expect(sheet.textContent).not.toMatch(/\d/);
  });

  it('ISK-143_C4_no_skills_empty_state', async () => {
    withSkills([]);
    playRoom('normal');
    fireEvent.click(await screen.findByRole('button', { name: 'สกิล' }));
    const sheet = await screen.findByRole('dialog', { name: 'สกิลของเจ้า' });
    expect(within(sheet).getByText('ยังไม่มีสกิล')).toBeTruthy();
    expect(within(sheet).queryByRole('button', { name: /^ใช้/ })).toBeNull();
  });

  it('ISK-143_C5_scene_sheet_follows_place_and_travel_is_seen', async () => {
    const url = playRoom('normal');
    fireEvent.click(await screen.findByRole('button', { name: 'ฉาก' }));
    const art = () => document.querySelector<HTMLImageElement>('.place-art__img:not(.place-art__img--before)')?.getAttribute('src');
    const server = mockRoom(url) as unknown as { state: { phase: string; you: { place: { id: string; name: string } } }; broadcastState: () => void };
    await waitFor(() => expect(art()).toBe(placeArt('fountain', server.state.phase)));
    const before = art();
    server.state.you.place = { ...server.state.you.place, id: 'inn', name: 'โรงเตี๊ยมและกิลด์นักเดินทาง' };
    server.broadcastState();
    await waitFor(() => expect(art()).toBe(placeArt('inn', server.state.phase)));
    expect(art()).not.toBe(before);

    // [เดินทาง] in the scene sheet: the sheet steps aside so the travel list is what the person sees
    fireEvent.click(within(screen.getByRole('dialog', { name: 'แผงข้อมูล' })).getByRole('button', { name: 'เดินทาง' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'แผงข้อมูล' })).toBeNull());
    expect(screen.getByRole('dialog', { name: 'เดินทาง' })).toBeTruthy();
  });
});
