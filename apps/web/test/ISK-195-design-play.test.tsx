// ISK-195: the 'design-play' mock scenario carries the content of the design boards UI-P1 / UI-M1 / UI-P2 / UI-M2.
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { installMock, MOCK_TOKEN, mockBaseUrl } from '../src/mock/install.ts';
import { scenarioById } from '../src/mock/scenarios.ts';
import { PlayRoom } from '../src/PlayRoom.tsx';

const noop = () => {};
let uninstall: () => void;
beforeEach(() => {
  localStorage.clear();
  uninstall = installMock({ timeScale: 0.01, latencyMs: 0 });
});
afterEach(() => {
  cleanup();
  uninstall();
  vi.unstubAllGlobals();
});

const SKILLS = ['Blessing of Hearth', 'Luminous Strike', 'Ward of Light', 'Glare of Truth', 'Clear Horizon', 'Calculated Blow'];
const NPC = 'อย่าเพิ่งเข้าไป ข้าได้ยินเสียงบางอย่างขยับอยู่ในความมืด';
const MINE = 'ข้าจะใช้ Luminous Strike ส่องทาง แล้วค่อยๆ เดินลงไป';

describe('ISK-195', () => {
  it('ISK-195_C1_render_design_play', async () => {
    render(<PlayRoom apiBaseUrl={mockBaseUrl('design-play', 'k1')} token={MOCK_TOKEN} onBack={noop} onGameList={noop} onNeedCharacter={noop} onSessionLost={noop} />);
    const npc = await screen.findByText(NPC);
    const mine = await screen.findByText(MINE);
    for (const name of ['ไค', 'มิน', 'ต้น', 'เมย์']) expect((await screen.findAllByText(name)).length).toBeGreaterThan(0);
    expect((await screen.findAllByText('28/40')).length).toBeGreaterThan(0);
    expect((await screen.findAllByText('14/30')).length).toBeGreaterThan(0);
    expect((await screen.findAllByText('หวาดกลัว')).length).toBeGreaterThan(0);
    // the six skills, in this order
    const grid = await screen.findByRole('group', { name: 'สกิล' });
    expect(within(grid).getAllByRole('button').map((b) => b.getAttribute('aria-label'))).toEqual(SKILLS);
    expect(npc.compareDocumentPosition(mine) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('ISK-195_C2_state', () => {
    const { room } = scenarioById('design-play');
    const s = room.state;
    expect(scenarioById('design-play').id).toBe('design-play');
    expect([s.day, s.phase, s.turn]).toEqual([3, 'HESPERION', 2]);
    expect(s.weather).toEqual({ weather: 'Clear Night', disaster: false });
    expect(s.members.map((m) => m.name)).toEqual(['ไค', 'มิน', 'ต้น', 'เมย์']);
    expect(s.members.every((m) => m.online)).toBe(true);
    expect(s.submittedCount).toBe(2);
    expect(s.you.drowsy).toBe(false);
    expect(room.entries.length).toBeGreaterThan(0);
    expect(room.entries.every((e) => !('myVote' in e))).toBe(true);
  });
});
