// ISK-175: the Play room on a desktop screen (mockup P1): the party on the left, the character card + skill grid + folding tabs on the right.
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
  render(<PlayRoom apiBaseUrl={mockBaseUrl(scenario, `i175-${++cell}`)} token={MOCK_TOKEN} onBack={noop} onGameList={noop} onNeedCharacter={noop} onSessionLost={noop} />);
}
/** Scripts at half speed, so the state before the first step can be checked (Learnings GEN-100). */
function slowScripts() {
  uninstall();
  uninstall = installMock({ timeScale: 0.5, latencyMs: 0 });
}
const party = () => screen.findByRole('region', { name: 'ปาร์ตี้' });
const character = () => screen.findByRole('region', { name: 'ตัวละคร' });
const skills = async () => within(await screen.findByRole('region', { name: 'สกิล' }));
const row = async (name: string) => {
  const box = within(await party());
  return (await box.findByText(name)).closest('li') as HTMLElement;
};

describe('ISK-175', () => {
  it('ISK-175_C1_party_member_cards', async () => {
    playRoom('normal');
    const list = within(await party());
    for (const name of ['นก', 'เบล', 'ต้น']) expect(await list.findByText(name)).toBeTruthy();
    // ISK-197: the tag on the right: "เจ้า" on yours, online / offline as a word on the others; HP is only on your row
    expect(within(await row('ต้น')).getByText('ออฟไลน์')).toBeTruthy();
    expect(within(await row('เบล')).getByText('ออนไลน์')).toBeTruthy();
    expect(within(await row('นก')).getByText('เจ้า')).toBeTruthy();
    expect(within(await row('เบล')).queryByText('เจ้า')).toBeNull();
    expect(within(await row('เบล')).queryAllByRole('meter')).toHaveLength(0);
    await waitFor(() => expect(list.getAllByRole('meter')).toHaveLength(1));
    expect(within(await row('นก')).getAllByRole('meter')).toHaveLength(1);
    // ISK-197: the "ส่งแล้ว x/y" line is not under the list any more (the eye bar of ISK-198 carries it)
    expect(list.queryByText(/ส่งแล้ว/)).toBeNull();
  });

  it('ISK-175_C2_waiting_shows_only_the_count', { timeout: 10_000 }, async () => {
    slowScripts();
    playRoom('waiting');
    const list = within(await party());
    for (const name of ['เบล', 'ต้น']) {
      const li = await row(name);
      expect(li.textContent).toContain(name);
      expect(li.textContent).not.toMatch(/ส่งแล้ว|ยังไม่ส่ง/);
    }
    // the rows of everyone: no sent / not-sent word anywhere
    expect(list.getAllByRole('listitem').every((li) => !/ส่งแล้ว|ยังไม่ส่ง/.test(li.textContent ?? ''))).toBe(true);
  });

  it('ISK-175_C3_character_card_meters_and_chips', async () => {
    playRoom('normal');
    const card = within(await character());
    const hp = await card.findByRole('meter', { name: /HP/ });
    expect(hp.getAttribute('aria-valuenow')).toBe('22');
    expect(hp.getAttribute('aria-valuemax')).toBe('30');
    const stamina = card.getByRole('meter', { name: /Stamina/ });
    expect(stamina.getAttribute('aria-valuenow')).toBe('18');
    expect(stamina.getAttribute('aria-valuemax')).toBe('30');
    expect(card.getByText('เหรียญ').closest('div')!.textContent).toContain('18');
    // ISK-200 (P1): the status is a row with its icon, name and words; nothing to tap
    const list = within(await card.findByRole('list', { name: 'สถานะ' }));
    expect(list.getByText('หวาดกลัว')).toBeTruthy();
    expect(list.getByRole('img', { name: 'หวาดกลัว' })).toBeTruthy();
    expect(list.getByText('ใจสั่น ทำอะไรก็พลาดง่ายขึ้น')).toBeTruthy();
    expect(list.queryByRole('button')).toBeNull();
  });

  it('ISK-175_C4_skill_button_fills_the_action_box', async () => {
    playRoom('normal');
    const grid = within(await screen.findByRole('group', { name: 'สกิล' }));
    const btn = await grid.findByRole('button', { name: 'Glare of Truth' });
    expect(btn.querySelector('img, svg, [role="img"]')).toBeTruthy();
    expect((btn as HTMLButtonElement).disabled).toBe(false);
    const box = (await screen.findByRole('textbox', { name: /^พิมพ์สิ่งที่จะทำ/ })) as HTMLInputElement;
    expect(box.value).toBe('');
    fireEvent.click(btn);
    expect(box.value.startsWith('ใช้ Glare of Truth: ')).toBe(true);
  });

  it('ISK-175_C4b_exhausted_disables_the_skill', async () => {
    playRoom('exhausted');
    const btn = await within(await screen.findByRole('group', { name: 'สกิล' })).findByRole('button', { name: 'Glare of Truth' });
    expect((btn as HTMLButtonElement).disabled).toBe(true);
    // the grid did load (the skill is there) and the click on it changes nothing
    fireEvent.click(btn);
    expect(screen.queryByDisplayValue(/ใช้ Glare of Truth/)).toBeNull();
  });

  it('ISK-175_C5_many_skills_and_no_skills', async () => {
    playRoom('many-skills');
    const grid = within(await screen.findByRole('group', { name: 'สกิล' }));
    await waitFor(() => expect(grid.getAllByRole('button')).toHaveLength(6));
    cleanup();
    playRoom('no-skills');
    const card = await skills();
    expect(await card.findByText('ยังไม่มีสกิล')).toBeTruthy();
    expect(card.queryAllByRole('button')).toHaveLength(0);
    expect(screen.queryByRole('group', { name: 'สกิล' })).toBeNull();
  });

  it('ISK-175_C6_folding_tabs', async () => {
    playRoom('normal');
    const place = await screen.findByRole('tab', { name: 'สถานที่' });
    expect(place.getAttribute('aria-expanded')).toBe('true');
    const bag = screen.getByRole('tab', { name: 'กระเป๋า' });
    expect(bag.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByText('Prism of Truth')).toBeNull();
    fireEvent.click(bag);
    expect(bag.getAttribute('aria-expanded')).toBe('true');
    expect(await screen.findByText('Prism of Truth')).toBeTruthy();
    fireEvent.click(bag);
    expect(bag.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByText('Prism of Truth')).toBeNull();
  });

  it('ISK-175_C7_details_fold_and_no_self_tab', async () => {
    playRoom('normal');
    const card = within(await character());
    // ISK-200: the face + name is the button; the details open in a dialog
    const toggle = await card.findByRole('button', { name: 'รายละเอียดตัวละคร' });
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByText('กลัวความมืด')).toBeNull();
    fireEvent.click(toggle);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    const dialog = within(await screen.findByRole('dialog', { name: 'รายละเอียดตัวละคร' }));
    expect(dialog.getByText('วันนี้เหลือ 1')).toBeTruthy();
    expect(dialog.getByText('ช่างสังเกต')).toBeTruthy();
    expect(dialog.getByText('กลัวความมืด')).toBeTruthy();
    // the drowsy status is in the list "สถานะ" of the card
    expect(card.getByText('ง่วงซึม')).toBeTruthy();
    expect(screen.queryByRole('tab', { name: 'ตัวฉัน' })).toBeNull();
    expect(screen.getAllByRole('tab').map((t) => t.textContent)).toEqual(['สถานที่', 'กระเป๋า', 'คนรอบตัว']);
  });

  it('ISK-175_C7b_single_mode_has_no_sent_line', async () => {
    playRoom('single');
    const list = within(await party());
    expect(await list.findByText('นก')).toBeTruthy();
    expect(list.queryByText(/ส่งแล้ว/)).toBeNull();
  });
});
