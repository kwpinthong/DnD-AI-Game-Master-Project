// ISK-188: the phone (< 768) action bar is the same bar as the desktop one (ISK-177 / mockup M1): box, [ประเภท], [การกระทำลับ], [ส่ง action].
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
  const baseUrl = mockBaseUrl(scenario, `i188-${++cell}`);
  render(<PlayRoom apiBaseUrl={baseUrl} token={MOCK_TOKEN} onBack={noop} onGameList={noop} onNeedCharacter={noop} onSessionLost={noop} />);
  return baseUrl;
}
const form = async () => {
  const f = await screen.findByRole('form', { name: 'ส่ง action' });
  await screen.findByText('เชื่อมต่อแล้ว');
  return within(f);
};
const EIGHT = ['พูดคุย', 'สังเกต', 'สืบค้น', 'โจมตี', 'ป้องกัน', 'สวด', 'ลอบเร้น', 'พัก'];

describe('ISK-188', () => {
  it('ISK-188_C1_compact_bar_shape', async () => {
    playRoom('normal');
    const f = await form();
    // the phone frame is what rendered
    expect(document.querySelector('.v3m')).not.toBeNull();
    expect(f.getByRole('textbox', { name: 'พิมพ์สิ่งที่จะทำ' })).toBeTruthy();
    expect(f.getByRole('button', { name: 'ประเภท' })).toBeTruthy();
    expect(f.getByRole('button', { name: 'การกระทำลับ' })).toBeTruthy();
    expect(f.getByRole('button', { name: 'ส่ง action' })).toBeTruthy();
    expect(f.queryByRole('checkbox', { name: 'ลับ' })).toBeNull();
    expect(f.queryByRole('button', { name: 'อื่นๆ' })).toBeNull();
    expect(f.queryByRole('button', { name: 'ใช้สกิล' })).toBeNull();
    const skills = await screen.findByRole('group', { name: 'สกิล' });
    expect(skills.compareDocumentPosition(screen.getByRole('form', { name: 'ส่ง action' })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('ISK-188_C2_compact_kind_menu', async () => {
    playRoom('normal');
    const f = await form();
    const kind = f.getByRole('button', { name: 'ประเภท' });
    fireEvent.click(kind);
    const menu = screen.getByRole('menu');
    expect(within(menu).getAllByRole('menuitem').slice(0, 8).map((b) => b.textContent)).toEqual(EIGHT);
    fireEvent.click(within(menu).getByRole('menuitem', { name: 'สังเกต' }));
    expect((f.getByRole('textbox', { name: 'พิมพ์สิ่งที่จะทำ' }) as HTMLInputElement).value).toBe(prefillAction('', 'สังเกต'));
    expect(screen.queryByRole('menu')).toBeNull();
    fireEvent.click(kind);
    expect(screen.getByRole('menu')).toBeTruthy();
    fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' });
    expect(screen.queryByRole('menu')).toBeNull();
    expect(document.activeElement).toBe(kind);
  });

  it('ISK-188_C3_compact_secret_used', async () => {
    playRoom('secret-used');
    const f = await form();
    expect((f.getByRole('button', { name: 'การกระทำลับ' }) as HTMLButtonElement).disabled).toBe(true);
    // ISK-202: the warning chips of the phone are in the row under the header, not in the box's form
    expect(f.queryByText('ใช้ลับวันนี้แล้ว รีเซ็ตเช้าวันที่ 4')).toBeNull();
    expect(within(screen.getByRole('group', { name: 'สถานะและคำเตือน' })).getByText('ใช้ลับวันนี้แล้ว รีเซ็ตเช้าวันที่ 4')).toBeTruthy();
    fireEvent.click(f.getByRole('button', { name: 'ประเภท' }));
    expect(within(screen.getByRole('menu')).getByRole('menuitem', { name: 'พัก (5 เหรียญ)' })).toBeTruthy();
  });

  it('ISK-188_C4_compact_secret_send', async () => {
    const baseUrl = playRoom('normal');
    const receive = vi.spyOn(mockRoom(baseUrl), 'receive');
    const f = await form();
    receive.mockClear();
    fireEvent.change(f.getByRole('textbox', { name: 'พิมพ์สิ่งที่จะทำ' }), { target: { value: 'แอบดูกล่อง' } });
    const secret = f.getByRole('button', { name: 'การกระทำลับ' });
    fireEvent.click(secret);
    expect(secret.getAttribute('aria-pressed')).toBe('true');
    expect(receive).not.toHaveBeenCalled();
    fireEvent.click(f.getByRole('button', { name: 'ส่ง action' }));
    await waitFor(() => expect(receive).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ type: 'action', text: 'แอบดูกล่อง', visibility: 'secret' })));
  });
});
