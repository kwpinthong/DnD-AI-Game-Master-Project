// ISK-176: the Play feed as bubbles (mockup P1): narrator label, left / right sides, roll card, small vote icons.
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
  render(<PlayRoom apiBaseUrl={mockBaseUrl(scenario, `k${++cell}`)} token={MOCK_TOKEN} onBack={noop} onGameList={noop} onNeedCharacter={noop} onSessionLost={noop} />);
}
const feedOf = async () => within(await screen.findByRole('region', { name: 'เหตุการณ์ที่นี่' }));
const bubbleOf = (el: HTMLElement) => el.closest<HTMLElement>('[data-side]')!;
const SEQ10 = 'ชายผมแดงตะโกนขายยาสมุนไพรเสียงดัง';
const SEQ12 = 'คุณสังเกตว่านักบวชแจกขนมปัง';
/** The vote group and bubble of the entry whose text starts with `text` (seq 10 has no vote, 11 👍, 12 👎). */
async function voteBubble(text: string) {
  const feed = await feedOf();
  const bubble = bubbleOf(await feed.findByText((t) => t.startsWith(text)));
  const group = await within(bubble).findByRole('group', { name: 'ให้คะแนนข้อความของ AI GM' });
  return { group, bubble, feed };
}
function spyVotes() {
  const real = globalThis.fetch;
  const votes = vi.fn();
  vi.stubGlobal('fetch', (input: RequestInfo | URL, init?: RequestInit) => {
    if (/\/api\/game\/entries\/\d+\/vote/.test(String(input)) && init?.method === 'PUT') votes(String(input), JSON.parse(String(init.body)));
    return real(input, init);
  });
  return votes;
}

describe('ISK-176', () => {
  it('ISK-176_C1_sides_and_narrator_label', async () => {
    playRoom('normal');
    const feed = await feedOf();
    const lucia = await waitFor(() => {
      const hit = feed.getAllByText('ลูเซีย · NPC').filter((el) => el.closest('[data-side]'));
      expect(hit.length).toBeGreaterThan(0);
      return hit[0]!;
    });
    const npc = bubbleOf(lucia);
    expect(npc.getAttribute('data-side')).toBe('left');
    expect(npc.querySelector('.chat-avatar')).toBeTruthy();
    const visitor = bubbleOf(await feed.findByText('ผู้มาเยือนเสื้อคลุมแดง'));
    expect(visitor.getAttribute('data-side')).toBe('left');
    expect(visitor.querySelector('.chat-avatar')).toBeTruthy();
    expect(visitor.innerHTML).not.toMatch(/own|gold|ทอง/);
    const labels = feed.getAllByText('ผู้เล่าเรื่อง');
    expect(labels.length).toBeGreaterThan(0);
    for (const l of labels) expect(l.closest('.chat-narration')?.getAttribute('data-side')).toBe('left');
    cleanup();
    playRoom('waiting');
    const own = bubbleOf(await (await feedOf()).findByText('ตามนักบวชไปดูว่าเอาขนมปังมาจากไหน'));
    expect(own.getAttribute('data-side')).toBe('right');
  });

  it('ISK-176_C2_roll_card', async () => {
    playRoom('normal');
    const feed = await feedOf();
    const value = await feed.findByText('ทอย d20');
    const card = value.closest<HTMLElement>('.chat-roll')!;
    expect(card).toBeTruthy();
    expect(within(card).getByText('14')).toBeTruthy();
    expect(within(card).getByText('ยาก')).toBeTruthy();
    expect(within(card).getByText('สำเร็จ')).toBeTruthy();
  });

  it('ISK-176_C3_votes_shown_on_hover_or_focus', async () => {
    playRoom('vote');
    const { group, bubble } = await voteBubble(SEQ10);
    expect(group.getAttribute('data-shown')).toBe('false');
    fireEvent.mouseEnter(bubble);
    expect(group.getAttribute('data-shown')).toBe('true');
    for (const name of ['ถูกใจ', 'ไม่ถูกใจ', 'สำนวนแปลก']) expect(within(group).getByRole('button', { name })).toBeTruthy();
    fireEvent.mouseLeave(bubble);
    expect(group.getAttribute('data-shown')).toBe('false');
    fireEvent.focusIn(bubble);
    expect(group.getAttribute('data-shown')).toBe('true');
  });

  it('ISK-176_C4_down_vote_same_request_and_stays', async () => {
    const votes = spyVotes();
    playRoom('vote');
    const { group, bubble } = await voteBubble(SEQ10);
    fireEvent.mouseEnter(bubble);
    fireEvent.click(within(group).getByRole('button', { name: 'ไม่ถูกใจ' }));
    await waitFor(() => expect(votes).toHaveBeenCalledTimes(1));
    expect(votes.mock.calls[0]![0]).toContain('/api/game/entries/10/vote');
    expect(votes.mock.calls[0]![1]).toEqual({ vote: 'down' });
    await waitFor(() => expect(within(group).getByRole('button', { name: 'ไม่ถูกใจ' }).getAttribute('aria-pressed')).toBe('true'));
    fireEvent.mouseLeave(bubble);
    expect(group.getAttribute('data-shown')).toBe('true');
    expect(within(bubble).getAllByRole('group', { name: /^เหตุผลที่ไม่ถูกใจ/ })).toHaveLength(1);
  });

  it('ISK-176_C5_odd_wording_is_down_with_translation', async () => {
    const votes = spyVotes();
    playRoom('vote');
    const { group, bubble, feed } = await voteBubble(SEQ10);
    fireEvent.mouseEnter(bubble);
    fireEvent.click(within(group).getByRole('button', { name: 'สำนวนแปลก' }));
    await waitFor(() => expect(votes).toHaveBeenCalledTimes(1));
    expect(votes.mock.calls[0]![1]).toEqual({ vote: 'down', reasons: ['translation'] });
    expect(votes.mock.calls[0]![0]).toContain('/api/game/entries/10/vote');
    expect(feed.queryByText('สำนวนแปลก')).toBeNull();
    expect(document.querySelector('.chat-feed')!.textContent).not.toContain('สำนวนแปลก');
  });

  it('ISK-176_C6_reload_keeps_vote_shown_and_gm_has_none', async () => {
    playRoom('normal');
    const { group } = await voteBubble(SEQ12);
    expect(within(group).getByRole('button', { name: 'ไม่ถูกใจ' }).getAttribute('aria-pressed')).toBe('true');
    expect(group.getAttribute('data-shown')).toBe('true');
    cleanup();
    playRoom('gm');
    const feed = await feedOf();
    const narration = await waitFor(() => {
      const n = document.querySelector<HTMLElement>('.chat-narration');
      expect(n).toBeTruthy();
      return n!;
    });
    fireEvent.mouseEnter(bubbleOf(narration));
    expect(feed.queryByRole('button', { name: 'ถูกใจ' })).toBeNull();
  });
});
