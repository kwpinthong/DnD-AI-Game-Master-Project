// ISK-177: the action bar of the Play room on a desktop screen (mockups P1 / P2): the box, [ประเภท] menu, [ใช้สกิล] dialog, [การกระทำลับ] toggle.
import { PLAYER_TEXT_MAX } from '@isekai/protocol';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { installMock, MOCK_TOKEN, mockBaseUrl, mockRoom } from '../src/mock/install.ts';
import { prefillAction } from '../src/play/chat/chat-model.ts';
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
  const baseUrl = mockBaseUrl(scenario, `i177-${++cell}`);
  render(<PlayRoom apiBaseUrl={baseUrl} token={MOCK_TOKEN} onBack={noop} onGameList={noop} onNeedCharacter={noop} onSessionLost={noop} />);
  return baseUrl;
}
function slowScripts() {
  uninstall();
  uninstall = installMock({ timeScale: 0.5, latencyMs: 0 });
}
const form = async () => {
  const f = await screen.findByRole('form', { name: 'ส่ง action' });
  await screen.findByText('เชื่อมต่อแล้ว');
  return within(f);
};
const box = async () => (await form()).getByRole('textbox', { name: 'พิมพ์สิ่งที่จะทำ' }) as HTMLInputElement;

describe('ISK-177', () => {
  it('ISK-177_C1_bar_shape', async () => {
    playRoom('normal');
    const f = await form();
    expect(f.getByRole('textbox', { name: 'พิมพ์สิ่งที่จะทำ' })).toBeTruthy();
    expect(f.getByRole('status').textContent).toContain(`0/${PLAYER_TEXT_MAX}`);
    for (const name of ['ส่ง action', 'ใช้สกิล', 'การกระทำลับ', 'ประเภท']) expect(f.getByRole('button', { name })).toBeTruthy();
    expect(f.queryByRole('button', { name: 'โจมตี' })).toBeNull();
    expect(f.queryByRole('checkbox', { name: 'ลับ' })).toBeNull();
  });

  it('ISK-177_C2_role_menu', async () => {
    playRoom('normal');
    const f = await form();
    const opener = f.getByRole('button', { name: 'ประเภท' });
    fireEvent.click(opener);
    const menu = screen.getByRole('menu');
    expect(within(menu).getAllByRole('menuitem').map((m) => m.textContent)).toEqual(['พูดคุย', 'สังเกต', 'สืบค้น', 'โจมตี', 'ป้องกัน', 'สวด', 'ลอบเร้น', 'พัก']);
    fireEvent.click(within(menu).getByRole('menuitem', { name: 'สังเกต' }));
    expect((await box()).value).toBe(prefillAction('', 'สังเกต'));
    expect(screen.queryByRole('menu')).toBeNull();
    fireEvent.click(f.getByRole('button', { name: 'ประเภท' }));
    expect(screen.getByRole('menu')).toBeTruthy();
    fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' });
    expect(screen.queryByRole('menu')).toBeNull();
    expect(document.activeElement).toBe(f.getByRole('button', { name: 'ประเภท' }));
  });

  it('ISK-177_C3_secret_used_and_place_chip', async () => {
    playRoom('secret-used');
    const f = await form();
    fireEvent.click(f.getByRole('button', { name: 'ประเภท' }));
    fireEvent.click(within(screen.getByRole('menu')).getByRole('menuitem', { name: 'พัก (5 เหรียญ)' }));
    expect((await box()).value).toBe('พัก (5 เหรียญ)');
    expect((f.getByRole('button', { name: 'การกระทำลับ' }) as HTMLButtonElement).disabled).toBe(true);
    expect(f.getByText('ใช้ลับวันนี้แล้ว รีเซ็ตเช้าวันที่ 4')).toBeTruthy();
  });

  it('ISK-177_C4_skill_dialog', async () => {
    playRoom('normal');
    const f = await form();
    const opener = f.getByRole('button', { name: 'ใช้สกิล' });
    fireEvent.click(opener);
    const dialog = within(screen.getByRole('dialog', { name: 'เลือกสกิลที่จะใช้' }));
    // ISK-201 (P2): the row already shows the words; the press adds the detail (a second copy) and [ใช้ ...]
    expect(dialog.getAllByText('มองทะลุคำโกหกของคนตรงหน้า').length).toBe(1);
    expect(dialog.queryByRole('button', { name: 'ใช้ Glare of Truth' })).toBeNull();
    fireEvent.click(await dialog.findByRole('button', { name: 'Glare of Truth' }));
    expect(dialog.getAllByText('มองทะลุคำโกหกของคนตรงหน้า').length).toBe(2);
    fireEvent.click(dialog.getByRole('button', { name: 'ใช้ Glare of Truth' }));
    expect(screen.queryByRole('dialog', { name: 'เลือกสกิลที่จะใช้' })).toBeNull();
    expect((await box()).value.startsWith('ใช้ Glare of Truth: ')).toBe(true);
    fireEvent.click(f.getByRole('button', { name: 'ใช้สกิล' }));
    expect(screen.getByRole('dialog', { name: 'เลือกสกิลที่จะใช้' })).toBeTruthy();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: 'เลือกสกิลที่จะใช้' })).toBeNull();
    expect(document.activeElement).toBe(f.getByRole('button', { name: 'ใช้สกิล' }));
  });

  it('ISK-177_C5_secret_toggle_sends_secret', async () => {
    const baseUrl = playRoom('normal');
    const receive = vi.spyOn(mockRoom(baseUrl), 'receive');
    const f = await form();
    receive.mockClear();
    const toggle = f.getByRole('button', { name: 'การกระทำลับ' });
    expect(toggle.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(toggle);
    expect(toggle.getAttribute('aria-pressed')).toBe('true');
    fireEvent.change(await box(), { target: { value: 'แอบดูกล่อง' } });
    fireEvent.click(f.getByRole('button', { name: 'ส่ง action' }));
    await waitFor(() => expect(receive).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ type: 'action', text: 'แอบดูกล่อง', visibility: 'secret' })));
  });

  it('ISK-177_C6_waiting_status_and_edit', { timeout: 10_000 }, async () => {
    slowScripts();
    playRoom('waiting');
    const f = await form();
    const sent = f.getByText('ส่งแล้ว (เปิดเผย): ตามนักบวชไปดูว่าเอาขนมปังมาจากไหน');
    const wait = f.getByText('รอผู้เล่นอื่น ส่งแล้ว 2/3');
    expect(wait.textContent).not.toMatch(/เบล|ต้น/);
    const field = f.getByRole('textbox', { name: 'พิมพ์สิ่งที่จะทำ' });
    // the status lines sit above the box
    expect(sent.compareDocumentPosition(field) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(wait.compareDocumentPosition(field) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    fireEvent.click(f.getByRole('button', { name: 'แก้ไข' }));
    expect((await box()).value).toBe('ตามนักบวชไปดูว่าเอาขนมปังมาจากไหน');
  });

  it('ISK-177_C7_text_limit', async () => {
    playRoom('normal');
    const f = await form();
    fireEvent.change(await box(), { target: { value: 'ก'.repeat(PLAYER_TEXT_MAX + 30) } });
    expect((await box()).value).toHaveLength(PLAYER_TEXT_MAX);
    expect(f.getByRole('status').textContent).toContain(`${PLAYER_TEXT_MAX}/${PLAYER_TEXT_MAX}`);
    expect(f.getByRole('status').textContent).toContain(`ตัดเหลือ ${PLAYER_TEXT_MAX} ตัว`);
  });
});
