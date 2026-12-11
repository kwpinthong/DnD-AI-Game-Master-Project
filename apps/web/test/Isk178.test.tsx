// ISK-178: the Play room on a phone (390, mockups M1 / M2): character header, the skill row above the box, sheets for a skill / a status, the ☰ menu.
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { installMock, MOCK_TOKEN, mockBaseUrl } from '../src/mock/install.ts';
import { PlayRoom } from '../src/PlayRoom.tsx';

const noop = () => {};
let uninstall: () => void;
let cell = 0;

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: true, media: query, addEventListener: noop, removeEventListener: noop, addListener: noop, removeListener: noop, onchange: null, dispatchEvent: () => false }));
  uninstall = installMock({ timeScale: 0.01, latencyMs: 0 });
});
afterEach(() => {
  cleanup();
  uninstall();
  vi.unstubAllGlobals();
  window.history.replaceState(null, '');
});

function playRoom(scenario: string) {
  render(<PlayRoom apiBaseUrl={mockBaseUrl(scenario, `i178-${++cell}`)} token={MOCK_TOKEN} onBack={noop} onGameList={noop} onNeedCharacter={noop} onSessionLost={noop} />);
}
const header = async () => within(await screen.findByRole('banner'));
const MENU_ITEMS = ['สถานที่', 'กระเป๋า', 'คนรอบตัว', 'แผนที่', 'ประวัติ', 'กลับห้องรอ', 'รายการเกม', 'รายงาน / ข้อเสนอ'];

describe('ISK-178', () => {
  it('ISK-178_C1_header_character_meters_time_no_dial_no_tabbar', async () => {
    playRoom('normal');
    const head = await header();
    await waitFor(() => expect(head.getByText('ลิน')).toBeTruthy());
    // ISK-202 (M1): the numbers are words (no bars), the date is a short chip
    expect(head.getByText(/^HP 22\//)).toBeTruthy();
    expect(head.getByText(/^ST 18\//)).toBeTruthy();
    expect(head.queryByRole('meter')).toBeNull();
    expect(head.getByText('วัน 3 · บ่าย')).toBeTruthy();
    // the phone frame is really what rendered (a header with the ☰ button), so the zeros below mean something
    expect(head.getByRole('button', { name: 'เมนู' })).toBeTruthy();
    expect(document.querySelector('.v3m')).not.toBeNull();
    expect(screen.queryByRole('img', { name: /นาฬิกาแดด|ช่วงเวลา/ })).toBeNull();
    expect(document.querySelector('.hud-dial')).toBeNull();
    expect(document.querySelector('.v3m-nav')).toBeNull();
    expect(screen.queryByRole('navigation', { name: 'แผงข้อมูล' })).toBeNull();
  });

  it('ISK-178_C2_skill_row_sheet_use', async () => {
    playRoom('normal');
    const row = await screen.findByRole('group', { name: 'สกิล' });
    const form = screen.getByRole('form', { name: 'ส่ง action' });
    expect(row.compareDocumentPosition(form) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const skill = await within(row).findByRole('button', { name: 'Glare of Truth' });
    expect(screen.queryByRole('dialog', { name: 'Glare of Truth' })).toBeNull();
    // ISK-202 (M2): a tap on the icon opens the list "สกิลของเจ้า"; a tap on its row shows the words and [ใช้ …]
    fireEvent.click(skill);
    const sheet = await screen.findByRole('dialog', { name: 'สกิลของเจ้า' });
    expect(within(sheet).queryByRole('button', { name: 'ใช้ Glare of Truth' })).toBeNull();
    fireEvent.click(within(sheet).getByRole('button', { name: 'Glare of Truth' }));
    expect(within(sheet).getAllByText('มองทะลุคำโกหกของคนตรงหน้า')).toHaveLength(2); // its row and the detail
    fireEvent.click(within(sheet).getByRole('button', { name: 'ใช้ Glare of Truth' }));
    expect(screen.queryByRole('dialog', { name: 'สกิลของเจ้า' })).toBeNull();
    expect((screen.getByRole('textbox', { name: 'พิมพ์สิ่งที่จะทำ' }) as HTMLInputElement).value.startsWith('ใช้ Glare of Truth: ')).toBe(true);
  });

  it('ISK-178_C3_status_chip_sheet_esc_focus', async () => {
    playRoom('statuses');
    // ISK-202: the chips are the row under the header, not in it
    const row = within(await screen.findByRole('group', { name: 'สถานะและคำเตือน' }));
    const chip = await row.findByRole('button', { name: 'หวาดกลัว' });
    expect((await header()).queryByRole('button', { name: 'หวาดกลัว' })).toBeNull();
    chip.focus();
    fireEvent.click(chip);
    const sheet = await screen.findByRole('dialog', { name: 'หวาดกลัว' });
    expect(within(sheet).getByText('ใจสั่น ทำอะไรก็พลาดง่ายขึ้น')).toBeTruthy();
    fireEvent.keyDown(document, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'หวาดกลัว' })).toBeNull());
    expect(document.activeElement).toBe(chip);
  });

  it('ISK-178_C4_menu_items_people_escape', async () => {
    playRoom('normal');
    const head = await header();
    await waitFor(() => expect(head.getByText('ลิน')).toBeTruthy());
    const opener = head.getByRole('button', { name: 'เมนู' });
    opener.focus();
    fireEvent.click(opener);
    const menu = await screen.findByRole('dialog', { name: 'เมนู' });
    for (const name of MENU_ITEMS) expect(within(menu).getByRole('button', { name })).toBeTruthy();
    fireEvent.click(within(menu).getByRole('button', { name: 'คนรอบตัว' }));
    const sheet = await screen.findByRole('dialog', { name: 'แผงข้อมูล' });
    const party = await within(sheet).findByRole('list', { name: 'สมาชิกปาร์ตี้' });
    expect(within(party).getByText('เบล')).toBeTruthy();
    expect(within(party).getByText('ต้น')).toBeTruthy();
    // ISK-197: the count is not under the party list any more
    expect(within(sheet).queryByText(/ส่งแล้ว/)).toBeNull();
    fireEvent.click(within(sheet).getByRole('button', { name: 'ปิด' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'แผงข้อมูล' })).toBeNull());

    fireEvent.click(opener);
    expect(await screen.findByRole('dialog', { name: 'เมนู' })).toBeTruthy();
    fireEvent.keyDown(document, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'เมนู' })).toBeNull());
    expect(document.activeElement).toBe(opener);
  });

  it('ISK-178_C5_menu_map_opens_with_pins', async () => {
    playRoom('map-player-new');
    const head = await header();
    fireEvent.click(await head.findByRole('button', { name: 'เมนู' }));
    const menu = await screen.findByRole('dialog', { name: 'เมนู' });
    fireEvent.click(within(menu).getByRole('button', { name: 'แผนที่' }));
    const map = await screen.findByRole('dialog', { name: 'แผนที่' });
    expect(await within(map).findByRole('img', { name: /แผนที่เมือง/ })).toBeTruthy();
    expect((await within(map).findByRole('button', { name: 'น้ำพุกลางเมือง' })).tagName).toBe('BUTTON');
    expect(screen.queryByRole('dialog', { name: 'เมนู' })).toBeNull();
  });
});
