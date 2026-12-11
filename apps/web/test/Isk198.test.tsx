// ISK-198: the middle column of the desktop Play room as mockup P1: turn bar, divider, narrator, bubbles, roll card, status chips, hover votes.
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { installMock, MOCK_TOKEN, mockBaseUrl } from '../src/mock/install.ts';
import { PlayRoom } from '../src/PlayRoom.tsx';

const noop = () => {};
let uninstall: () => void;
let cell = 0;
beforeEach(() => {
  localStorage.clear();
  uninstall = installMock({ timeScale: 0.01, latencyMs: 0 });
});
afterEach(() => {
  cleanup();
  uninstall();
  vi.unstubAllGlobals();
});

function playRoom(scenario: string) {
  render(<PlayRoom apiBaseUrl={mockBaseUrl(scenario, `i198-${++cell}`)} token={MOCK_TOKEN} onBack={noop} onGameList={noop} onNeedCharacter={noop} onSessionLost={noop} />);
}
const feedOf = async () => within(await screen.findByRole('region', { name: 'เหตุการณ์ที่นี่' }));
const bubbleOf = (el: HTMLElement) => el.closest<HTMLElement>('[data-side]')!;

describe('ISK-198', () => {
  it('ISK-198_C1_turn_bar', async () => {
    playRoom('design-play');
    const bar = await waitFor(() => {
      const el = document.querySelector<HTMLElement>('[data-design=turn-bar]');
      expect(el).toBeTruthy();
      return el!;
    });
    const w = within(bar);
    expect(w.getByText('ตา 2/2')).toBeTruthy();
    expect(w.getByText('ส่งแล้ว 2/4')).toBeTruthy();
    for (const name of ['ไค', 'มิน', 'ต้น', 'เมย์']) expect(w.getByText(name)).toBeTruthy();
    expect(document.querySelector('[data-design=feed]')?.contains(bar)).toBe(true);
  });

  it('ISK-198_C2_divider_and_narrator_label', async () => {
    playRoom('design-play');
    const feed = await feedOf();
    const day = await feed.findByText('วันที่ 3 · ยามค่ำ');
    const labels = feed.getAllByText('ผู้เล่าเรื่อง');
    expect(labels).toHaveLength(2);
    // the day line comes before the first narrator label
    expect(day.compareDocumentPosition(labels[0]!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(feed.queryByText('ผู้บรรยาย')).toBeNull();
    expect(document.querySelector('.chat-feed')!.textContent).not.toContain('ผู้บรรยาย');
    const art = [...document.querySelectorAll<HTMLImageElement>('.chat-feed img')].filter((i) => i.getAttribute('src')?.includes('kit-divider'));
    expect(art.length).toBeGreaterThan(0);
    // the divider picture is above the day line
    expect(art[0]!.compareDocumentPosition(day) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('ISK-198_C3_npc_left_and_own_right_with_avatars', async () => {
    playRoom('design-play');
    const feed = await feedOf();
    const npc = bubbleOf(await feed.findByText('อาจารย์เซเรน · NPC'));
    expect(npc.getAttribute('data-side')).toBe('left');
    expect(npc.querySelector('img')).toBeTruthy();
    const own = bubbleOf(await feed.findByText('ไค (เจ้า)'));
    expect(own.getAttribute('data-side')).toBe('right');
    expect(own.querySelector('img')).toBeTruthy();
    expect(within(own).getByText('ข้าจะใช้ Luminous Strike ส่องทาง แล้วค่อยๆ เดินลงไป')).toBeTruthy();
  });

  it('ISK-198_C4_roll_card', async () => {
    playRoom('design-play');
    const feed = await feedOf();
    const card = (await feed.findByText('ทอย d20')).closest<HTMLElement>('.chat-roll')!;
    expect(card).toBeTruthy();
    const w = within(card);
    expect(w.getByText('15')).toBeTruthy();
    expect(w.getByText('ปานกลาง')).toBeTruthy();
    expect(w.getByText('สำเร็จ')).toBeTruthy();
    const icon = w.getByRole('img', { name: 'Luminous Strike' });
    expect(icon.getAttribute('src')).toBeTruthy();
    expect(card.textContent).not.toMatch(/\+\s*\d/);
    expect(card.textContent).not.toMatch(/=\s*\d/);
  });

  it('ISK-198_C5_status_chip_with_icon', async () => {
    playRoom('design-play');
    const feed = await feedOf();
    const chip = (await feed.findByText('หวาดกลัว · ไค')).closest<HTMLElement>('.chat-status')!;
    expect(chip).toBeTruthy();
    expect(chip.querySelector('img')?.getAttribute('src')).toBeTruthy();
    expect(chip.getAttribute('data-kind')).toBe('curse');
    expect(feed.queryByText(/ตาพร่า/)).toBeNull();
  });

  it('ISK-198_C6_votes_hidden_until_hover', async () => {
    const real = globalThis.fetch;
    const votes = vi.fn();
    vi.stubGlobal('fetch', (input: RequestInfo | URL, init?: RequestInit) => {
      if (/\/api\/game\/entries\/\d+\/vote/.test(String(input)) && init?.method === 'PUT') votes(String(input), JSON.parse(String(init.body)));
      return real(input, init);
    });
    playRoom('vote');
    const feed = await feedOf();
    const bubble = bubbleOf(await feed.findByText((t) => t.startsWith('ชายผมแดงตะโกนขายยาสมุนไพรเสียงดัง')));
    const group = await within(bubble).findByRole('group', { name: 'ให้คะแนนข้อความของ AI GM' });
    expect(group.getAttribute('data-shown')).toBe('false');
    fireEvent.mouseEnter(bubble);
    expect(group.getAttribute('data-shown')).toBe('true');
    fireEvent.click(within(group).getByRole('button', { name: 'ไม่ถูกใจ' }));
    await waitFor(() => expect(votes).toHaveBeenCalledTimes(1));
    expect(votes.mock.calls[0]![0]).toContain('/api/game/entries/10/vote');
    expect(votes.mock.calls[0]![1]).toEqual({ vote: 'down' });
  });
});
