// ISK-142: the Play room on a desktop screen (mockup P1): status chips with a picture, vote reason chips, status line.
import { PLAYER_TEXT_MAX } from '@isekai/protocol';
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
// ISK-175: the chips are in the character card (the "ตัวฉัน" tab is gone on a desktop screen).
const chip = async () => {
  return within(await screen.findByRole('list', { name: 'สถานะ' })).findByRole('button', { name: 'หวาดกลัว' });
};

describe('ISK-142', () => {
  it('ISK-142_C1_status_chip_icon_name', async () => {
    playRoom('statuses');
    const btn = await chip();
    expect(btn.querySelector('img, svg, [role="img"]')).toBeTruthy();
    expect(btn.textContent).toContain('หวาดกลัว');
    expect(screen.getByRole('list', { name: 'สถานะ' }).textContent).not.toMatch(/\d/);
  });

  it('ISK-142_C2_focus_shows_description', async () => {
    playRoom('statuses');
    const btn = await chip();
    expect(screen.queryByText('ใจสั่น ทำอะไรก็พลาดง่ายขึ้น')).toBeNull();
    fireEvent.focus(btn);
    expect(screen.getByText('ใจสั่น ทำอะไรก็พลาดง่ายขึ้น')).toBeTruthy();
    fireEvent.blur(btn);
    expect(screen.queryByText('ใจสั่น ทำอะไรก็พลาดง่ายขึ้น')).toBeNull();
  });

  it('ISK-142_C3_vote_reason_chips_one_group', async () => {
    const real = globalThis.fetch;
    const votes = vi.fn();
    vi.stubGlobal('fetch', (input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input).includes('/vote') && init?.method === 'PUT') votes(init.body);
      return real(input, init);
    });
    playRoom('vote');
    const reasons = { name: /^เหตุผลที่ไม่ถูกใจ/ };
    const group = await screen.findByRole('group', reasons);
    expect(group.closest('.vote-buttons')).toBeTruthy();
    expect(screen.getAllByRole('group', reasons)).toHaveLength(1);
    const first = within(group).getAllByRole('button')[0]!;
    fireEvent.click(first);
    await waitFor(() => expect(votes).toHaveBeenCalledTimes(1));
    expect(String(votes.mock.calls[0]![0])).toContain('reasons');
  });

  it('ISK-142_C4_counter_and_status_line', async () => {
    playRoom('normal');
    const box = (await screen.findByLabelText('พิมพ์สิ่งที่จะทำ')) as HTMLInputElement;
    fireEvent.change(box, { target: { value: 'ก'.repeat(201) } });
    const count = screen.getByText(`${PLAYER_TEXT_MAX}/${PLAYER_TEXT_MAX}`);
    expect(box.value).toBe('ก'.repeat(PLAYER_TEXT_MAX));
    expect(count.closest('[role="status"]')).toBeTruthy();
  });
});
