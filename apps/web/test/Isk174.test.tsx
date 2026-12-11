// ISK-174: the Play room on a desktop screen as mockup P1: a thin top bar (game name, day / period / turn pill, ☰) over three columns.
import { CONTRACT_FIXTURES } from '@isekai/protocol/contract';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { installMock, MOCK_TOKEN, mockBaseUrl } from '../src/mock/install.ts';
import { PlayRoom } from '../src/PlayRoom.tsx';

const noop = () => {};
let uninstall: () => void;
let cell = 0;
const GAME_NAME = CONTRACT_FIXTURES.GameView[1]!.name;

beforeEach(() => {
  localStorage.clear();
  uninstall = installMock({ timeScale: 0.01, latencyMs: 0 });
});
afterEach(() => {
  cleanup();
  uninstall();
});

function playRoom(scenario: string) {
  const baseUrl = mockBaseUrl(scenario, `i174-${++cell}`);
  render(<PlayRoom apiBaseUrl={baseUrl} token={MOCK_TOKEN} onBack={noop} onGameList={noop} onNeedCharacter={noop} onSessionLost={noop} />);
  return baseUrl;
}
const banner = async () => screen.findByRole('banner');
const pill = (bar: HTMLElement, text: string, timeout = 1000) => waitFor(() => expect(within(bar).getByText(text)).toBeTruthy(), { timeout });

describe('ISK-174', () => {
  it('ISK-174_C1_thin_bar_game_name_and_pill', async () => {
    playRoom('normal');
    const el = await banner();
    await pill(el, 'วันที่ 3 · ยามบ่าย · ตา 1/2');
    const bar = within(el);
    expect(await bar.findByText(GAME_NAME)).toBeTruthy();
    expect(bar.getByRole('button', { name: 'เมนู' })).toBeTruthy();
    // ISK-196: the weather icon of the date chip is the only picture
    expect(bar.getAllByRole('img').map((i) => i.getAttribute('aria-label'))).toEqual(['ฝนตก']);
    expect(bar.queryAllByRole('meter')).toHaveLength(0);
    expect(bar.queryByText('HP')).toBeNull();
    expect(bar.queryByText(/แรง|เหรียญ/)).toBeNull();
    // the character did load (the values live in the right column now), so the empty bar is not an empty page
    // (ISK-197: the party column has our HP too, so ask the character column)
    expect(await within(await screen.findByRole('region', { name: 'ตัวละคร' })).findByText('HP')).toBeTruthy();
  });

  it('ISK-174_C2_three_regions_story_holds_feed_and_form', async () => {
    playRoom('normal');
    const party = await screen.findByRole('region', { name: 'ปาร์ตี้' });
    const story = await screen.findByRole('region', { name: 'เนื้อเรื่อง' });
    const character = await screen.findByRole('region', { name: 'ตัวละคร' });
    expect(screen.getAllByRole('region', { name: /^(ปาร์ตี้|เนื้อเรื่อง|ตัวละคร)$/ })).toHaveLength(3);
    expect(within(story).getByRole('region', { name: 'เหตุการณ์ที่นี่' })).toBeTruthy();
    expect(within(story).getByRole('form', { name: 'ส่ง action' })).toBeTruthy();
    expect(within(party).queryByRole('form', { name: 'ส่ง action' })).toBeNull();
    expect(within(character).queryByRole('form', { name: 'ส่ง action' })).toBeNull();
    expect(within(party).getAllByRole('listitem').length).toBeGreaterThan(0);
    expect(within(character).getByRole('tablist')).toBeTruthy();
  });

  it('ISK-174_C3_menu_has_history_and_escape_returns_focus', async () => {
    playRoom('normal');
    const bar = within(await banner());
    const menu = await bar.findByRole('button', { name: 'เมนู' });
    expect(menu.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(menu);
    expect(menu.getAttribute('aria-expanded')).toBe('true');
    for (const name of ['ประวัติ', 'กลับห้องรอ', 'รายการเกม', 'รายงาน / ข้อเสนอ']) expect(screen.getByRole('button', { name })).toBeTruthy();
    expect(screen.getByRole('list', { name: 'ผู้เล่นในห้อง' })).toBeTruthy();
    // no [ประวัติ] on the bar itself any more
    expect(bar.queryByRole('button', { name: 'ประวัติ' })).toBeNull();
    fireEvent.keyDown(screen.getByRole('button', { name: 'ประวัติ' }), { key: 'Escape' });
    expect(screen.queryByRole('list', { name: 'ผู้เล่นในห้อง' })).toBeNull();
    expect(document.activeElement).toBe(menu);
  });

  it('ISK-174_C3b_history_from_menu_opens_the_log', async () => {
    playRoom('normal');
    fireEvent.click(await screen.findByRole('button', { name: 'เมนู' }));
    fireEvent.click(screen.getByRole('button', { name: 'ประวัติ' }));
    expect(await screen.findByRole('button', { name: /กลับ/ })).toBeTruthy();
    expect(screen.queryByRole('list', { name: 'ผู้เล่นในห้อง' })).toBeNull();
  });

  it('ISK-174_C4_pill_changes_with_the_period', { timeout: 10_000 }, async () => {
    uninstall();
    uninstall = installMock({ timeScale: 0.5, latencyMs: 0 });
    playRoom('period-change');
    const bar = await banner();
    await pill(bar, 'วันที่ 3 · ยามบ่าย · ตา 1/2');
    await pill(bar, 'วันที่ 3 · ยามค่ำ · ตา 1/2', 5000);
    expect(within(bar).queryByText('วันที่ 3 · ยามบ่าย · ตา 1/2')).toBeNull();
  });

  it('ISK-174_C5_gm_keeps_console_alert_and_menu_history', async () => {
    playRoom('gm');
    const console_ = await screen.findByRole('region', { name: 'GM console' });
    expect(console_).toBeTruthy();
    await waitFor(async () => expect((await screen.findAllByRole('alert')).map((a) => a.textContent)).toContain('เทิร์นนี้สรุปแล้ว รอ GM อนุมัติ'));
    // the console has a banner of its own: the top bar is the one with [เมนู]
    const top = await waitFor(() => {
      const found = screen.getAllByRole('banner').find((b) => within(b).queryByRole('button', { name: 'เมนู' }));
      expect(found).toBeTruthy();
      return found!;
    });
    const bar = within(top);
    await bar.findByText(/^วันที่ \d+ · ยาม.+ · ตา \d\/2$/);
    fireEvent.click(bar.getByRole('button', { name: 'เมนู' }));
    expect(screen.getByRole('button', { name: 'ประวัติ' })).toBeTruthy();
    expect(screen.queryByRole('region', { name: 'ตัวละคร' })).toBeNull();
  });
});
