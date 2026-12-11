// ISK-196: the desktop top bar of the Play room as mockup P1: brand, game name, one date chip (weather as an icon), ☰.
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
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
});

function playRoom(scenario: string) {
  render(<PlayRoom apiBaseUrl={mockBaseUrl(scenario, `i196-${++cell}`)} token={MOCK_TOKEN} onBack={noop} onGameList={noop} onNeedCharacter={noop} onSessionLost={noop} />);
}
const banner = async () => within(await screen.findByRole('banner'));

describe('ISK-196', () => {
  it('ISK-196_C1_design_play_banner', async () => {
    playRoom('design-play');
    const bar = await banner();
    expect(await bar.findByText('Isekai Chronicles')).toBeTruthy();
    expect(await bar.findByText('หุบเขาเถ้าถ่าน')).toBeTruthy();
    expect(await bar.findByText('วันที่ 3 · ยามค่ำ · ตา 2/2')).toBeTruthy();
    expect(bar.queryByText(/ส่งแล้ว/)).toBeNull();
  });

  it('ISK-196_C2_weather_icon_in_chip', async () => {
    playRoom('normal');
    const bar = await banner();
    const icon = await bar.findByLabelText('ฝนตก');
    const chip = icon.closest('.hud-chip');
    expect(chip).toBeTruthy();
    expect(chip!.textContent).toMatch(/^วันที่ 3 · ยามบ่าย · ตา 1\/2$/);
    await waitFor(() => expect(bar.getAllByText(/ตา \d\/2/)).toHaveLength(1));
    const text = (document.querySelector('[role=banner]') as HTMLElement).textContent ?? '';
    expect(text).not.toContain('ฝนตก');
    expect(text).not.toContain('เทิร์น');
    expect(text).not.toContain('/12');
  });
});
