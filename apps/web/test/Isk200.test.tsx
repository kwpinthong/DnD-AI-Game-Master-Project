// ISK-200: the right column of the desktop Play room as mockup P1: character card (face, name, karma word, HP / Stamina, coins), the status list, the 3-column skill grid.
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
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
  render(<PlayRoom apiBaseUrl={mockBaseUrl(scenario, `i200-${++cell}`)} token={MOCK_TOKEN} onBack={noop} onGameList={noop} onNeedCharacter={noop} onSessionLost={noop} />);
}
const region = async (name: string) => {
  await waitFor(() => expect(document.querySelector(`[data-design=${name}]`)).toBeTruthy());
  return document.querySelector(`[data-design=${name}]`) as HTMLElement;
};
const SKILLS = ['Blessing of Hearth', 'Luminous Strike', 'Ward of Light', 'Glare of Truth', 'Clear Horizon', 'Calculated Blow'];

describe('ISK-200', () => {
  it('ISK-200_C1_top_box_values', async () => {
    playRoom('design-play');
    const top = within(await region('self-top'));
    expect(await top.findByText('ไค')).toBeTruthy();
    expect(top.getByText('ฝ่ายดี')).toBeTruthy();
    const hp = await top.findByRole('meter', { name: 'HP' });
    expect(hp.getAttribute('aria-valuenow')).toBe('28');
    expect(hp.getAttribute('aria-valuemax')).toBe('40');
    const stamina = top.getByRole('meter', { name: /Stamina/ });
    expect(stamina.getAttribute('aria-valuenow')).toBe('14');
    expect(stamina.getAttribute('aria-valuemax')).toBe('30');
    expect(top.getByText('28/40')).toBeTruthy();
    expect(top.getByText('14/30')).toBeTruthy();
    expect(top.getByText('เหรียญ')).toBeTruthy();
    expect(top.getByText('18')).toBeTruthy();
    // the box did render its numbers, so "no karma number" below is about a loaded box
    expect((await region('self-top')).textContent).toContain('กรรม');
    expect((await region('self-top')).textContent).not.toMatch(/กรรม\s*[+-]?\d/);
    expect(top.queryByText(/กรรม\s*[+-]?\d/)).toBeNull();
  });

  it('ISK-200_C2_status_rows', async () => {
    playRoom('design-play');
    const status = within(await region('self-status'));
    expect(await status.findByRole('heading', { name: 'สถานะ' })).toBeTruthy();
    const fear = (await status.findByText('หวาดกลัว')).closest('li') as HTMLElement;
    expect(within(fear).getByText('ใช้สกิลฝ่ายดีไม่ได้ และทอยทุกครั้งแย่ลง หายเองเมื่อถึงยามเช้า')).toBeTruthy();
    expect(within(fear).getByRole('img')).toBeTruthy();
    const blessed = status.getByText('อวยพร').closest('li') as HTMLElement;
    expect(blessed).not.toBe(fear);
    expect(within(blessed).getByRole('img')).toBeTruthy();
  });

  it('ISK-200_C3_skill_grid', async () => {
    playRoom('design-play');
    const content = within(await region('skills-content'));
    await waitFor(() => expect(content.getAllByRole('button')).toHaveLength(6));
    expect(content.getAllByRole('button').map((b) => b.getAttribute('aria-label'))).toEqual(SKILLS);
    const glare = content.getByRole('button', { name: 'Glare of Truth' });
    expect(within(glare).getByText('0/1')).toBeTruthy();
    // only the used skill carries the badge
    expect(content.getAllByText(/^\d+\/\d+$/)).toHaveLength(1);
    expect(content.getByText('แตะสกิลเพื่อดูรายละเอียด')).toBeTruthy();
  });

  it('ISK-200_C4_details_dialog', async () => {
    playRoom('design-play');
    const btn = await screen.findByRole('button', { name: 'รายละเอียดตัวละคร' });
    expect(screen.queryByText(/^คนอื่นเห็นคุณเป็น/)).toBeNull();
    btn.focus();
    fireEvent.click(btn);
    expect(await screen.findByText(/^คนอื่นเห็นคุณเป็น/)).toBeTruthy();
    fireEvent.keyDown(document, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByText(/^คนอื่นเห็นคุณเป็น/)).toBeNull());
    expect(document.activeElement).toBe(btn);
  });
});
