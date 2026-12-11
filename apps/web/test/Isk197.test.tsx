// ISK-197: the party column of the desktop Play room as mockup P1: face, name, tag on the right, our own HP + status icons.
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
  render(<PlayRoom apiBaseUrl={mockBaseUrl(scenario, `i197-${++cell}`)} token={MOCK_TOKEN} onBack={noop} onGameList={noop} onNeedCharacter={noop} onSessionLost={noop} />);
}
const party = () => screen.findByRole('region', { name: 'ปาร์ตี้' });
const row = async (name: string) => (await within(await party()).findByText(name)).closest('li') as HTMLElement;

describe('ISK-197', () => {
  it('ISK-197_C1_own_row_tag_hp_and_status', async () => {
    playRoom('design-play');
    const mine = within(await row('ไค'));
    expect(mine.getByText('เจ้า')).toBeTruthy();
    expect(await mine.findByText('28/40')).toBeTruthy();
    const hp = mine.getByRole('meter');
    expect(hp.getAttribute('aria-valuenow')).toBe('28');
    expect(hp.getAttribute('aria-valuemax')).toBe('40');
    expect(mine.getByRole('img', { name: 'หวาดกลัว' })).toBeTruthy();
  });

  it('ISK-197_C2_friend_rows_online_no_hp_no_sent_line', async () => {
    playRoom('design-play');
    const region = within(await party());
    await waitFor(() => expect(region.getAllByRole('listitem')).toHaveLength(4));
    for (const name of ['มิน', 'ต้น', 'เมย์']) {
      const li = await row(name);
      expect(within(li).getByText('ออนไลน์')).toBeTruthy();
      expect(within(li).queryAllByRole('meter')).toHaveLength(0);
    }
    // the own row did render its meter, so "no meter" above is about the friends and not a column that has not loaded
    expect(within(await row('ไค')).getAllByRole('meter')).toHaveLength(1);
    expect(region.queryByText(/ส่งแล้ว/)).toBeNull();
    expect((await party()).textContent).not.toMatch(/ส่งแล้ว/);
  });
});
