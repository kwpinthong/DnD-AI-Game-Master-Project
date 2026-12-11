// ISK-202: the Play room on a phone as mockups M1 / M2 (scenario design-play, 390): header, status chip row, skill row, box, skill + status sheets.
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { installMock, MOCK_TOKEN, mockBaseUrl, mockRoom } from '../src/mock/install.ts';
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

function playRoom() {
  const baseUrl = mockBaseUrl('design-play', `i202-${++cell}`);
  render(<PlayRoom apiBaseUrl={baseUrl} token={MOCK_TOKEN} onBack={noop} onGameList={noop} onNeedCharacter={noop} onSessionLost={noop} />);
  return baseUrl;
}
const banner = async () => {
  const head = await screen.findByRole('banner');
  await waitFor(() => expect(within(head).getByText('ไค')).toBeTruthy());
  return within(head);
};
const chipRow = async () => within(await screen.findByRole('group', { name: 'สถานะและคำเตือน' }));

describe('ISK-202', () => {
  it('ISK-202_C1_header_and_chip_row', async () => {
    playRoom();
    const head = await banner();
    expect(head.getByText('HP 28/40')).toBeTruthy();
    expect(head.getByText('ST 14/30')).toBeTruthy();
    expect(head.getByText('วัน 3 · ค่ำ')).toBeTruthy();
    // the phone frame is what rendered (☰ in the header), so "no meter" means something
    expect(head.getByRole('button', { name: 'เมนู' })).toBeTruthy();
    expect(head.getByRole('button', { name: 'รายละเอียดตัวละคร' })).toBeTruthy();
    expect(head.queryByRole('meter')).toBeNull();
    const row = await chipRow();
    expect(row.getByRole('button', { name: 'หวาดกลัว' })).toBeTruthy();
    expect(row.getByRole('button', { name: 'อวยพร' })).toBeTruthy();
    expect(row.getByText('ตา 2/2 · ส่งแล้ว 2/4')).toBeTruthy();
    // the chips are under the header, not in it
    expect(head.queryByRole('button', { name: 'หวาดกลัว' })).toBeNull();
    expect(row.getByText(/^เปิดเผย/)).toBeTruthy();
  });

  it('ISK-202_C2_box_row_and_secret_send', async () => {
    const baseUrl = playRoom();
    const receive = vi.spyOn(mockRoom(baseUrl), 'receive');
    const form = within(await screen.findByRole('form', { name: 'ส่ง action' }));
    await screen.findByText('เชื่อมต่อแล้ว');
    const box = form.getByRole('textbox', { name: 'พิมพ์สิ่งที่จะทำ' });
    expect(box.getAttribute('placeholder')).toBe('เจ้าจะทำอะไรต่อ…');
    for (const name of ['ประเภท', 'การกระทำลับ', 'ส่ง action']) expect(form.getByRole('button', { name })).toBeTruthy();
    expect(form.queryByText('ส่งแล้วแก้ได้จนหมดเวลา')).toBeNull();
    fireEvent.change(box, { target: { value: 'แอบดูกล่อง' } });
    fireEvent.click(form.getByRole('button', { name: 'การกระทำลับ' }));
    expect(form.getByRole('button', { name: 'การกระทำลับ' }).getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(form.getByRole('button', { name: 'ส่ง action' }));
    await waitFor(() => expect(receive).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ type: 'action', text: 'แอบดูกล่อง', visibility: 'secret' })));
  });

  it('ISK-202_C3_skill_sheet_rows_focus_use', async () => {
    playRoom();
    const row = within(await screen.findByRole('group', { name: 'สกิล' }));
    const icon = await row.findByRole('button', { name: 'Luminous Strike' });
    expect(screen.queryByRole('dialog', { name: 'สกิลของเจ้า' })).toBeNull();
    fireEvent.click(icon);
    const sheet = await screen.findByRole('dialog', { name: 'สกิลของเจ้า' });
    expect(sheet.getAttribute('data-design')).toBe('skill-sheet');
    const rows = within(sheet).getAllByRole('listitem');
    expect(rows).toHaveLength(6);
    expect(within(rows[0]!).getByText('Blessing of Hearth')).toBeTruthy();
    expect(within(rows[0]!).getByText('บัฟ')).toBeTruthy();
    const mine = within(sheet).getByRole('button', { name: 'Luminous Strike' });
    expect(document.activeElement).toBe(mine);
    expect(within(sheet).queryByRole('button', { name: 'ใช้ Luminous Strike' })).toBeNull();
    fireEvent.click(mine);
    expect(within(sheet).getByRole('button', { name: 'ใช้ Luminous Strike' })).toBeTruthy();
    fireEvent.keyDown(document, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'สกิลของเจ้า' })).toBeNull());
    expect(document.activeElement).toBe(icon);
  });

  it('ISK-202_C4_status_sheet_close_focus', async () => {
    playRoom();
    const row = await chipRow();
    const chip = await row.findByRole('button', { name: 'หวาดกลัว' });
    chip.focus();
    fireEvent.click(chip);
    const sheet = await screen.findByRole('dialog', { name: 'หวาดกลัว' });
    expect(sheet.getAttribute('data-design')).toBe('status-sheet');
    expect(within(sheet).getByRole('heading', { name: 'หวาดกลัว' })).toBeTruthy();
    expect(within(sheet).getByText('คำสาป')).toBeTruthy();
    expect(within(sheet).getByText('ใช้สกิลฝ่ายดีไม่ได้ และทอยทุกครั้งแย่ลง หายเองเมื่อถึงยามเช้า')).toBeTruthy();
    expect(within(sheet).queryByText(/^มาจาก:/)).toBeNull();
    fireEvent.click(within(sheet).getByRole('button', { name: 'ปิด' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'หวาดกลัว' })).toBeNull());
    expect(document.activeElement).toBe(chip);
  });
});
