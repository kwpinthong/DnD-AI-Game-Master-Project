// ISK-199: the action bar of the desktop Play room as mockup P1: big box with the counter inside, teal [ส่ง], tools row.
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { installMock, MOCK_TOKEN, mockBaseUrl, mockRoom } from '../src/mock/install.ts';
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
  const baseUrl = mockBaseUrl(scenario, `i199-${++cell}`);
  render(<PlayRoom apiBaseUrl={baseUrl} token={MOCK_TOKEN} onBack={noop} onGameList={noop} onNeedCharacter={noop} onSessionLost={noop} />);
  return baseUrl;
}
const bar = async () => {
  const f = await screen.findByRole('form', { name: 'ส่ง action' });
  await screen.findByText('เชื่อมต่อแล้ว');
  return f;
};
const TEXT = 'ข้าจะยืนบังมินไว้ แล้วร่าย Ward of Light';

describe('ISK-199', () => {
  it('ISK-199_C1_textarea_counter_inside', async () => {
    playRoom('design-play');
    const f = within(await bar());
    const box = f.getByRole('textbox', { name: 'พิมพ์สิ่งที่จะทำ' });
    expect(box.tagName).toBe('TEXTAREA');
    fireEvent.change(box, { target: { value: TEXT } });
    const count = f.getByText('40/200');
    expect(count).toBeTruthy();
    const counter = count.closest('[role=status]') as HTMLElement;
    expect(counter.parentElement).toBe(box.parentElement);
  });

  it('ISK-199_C2_buttons_and_hint', async () => {
    playRoom('design-play');
    const form = await bar();
    const f = within(form);
    const send = f.getByRole('button', { name: 'ส่ง action' });
    expect(send.textContent).toBe('ส่ง');
    const tools = ['ใช้สกิล', 'การกระทำลับ', 'ประเภท'].map((name) => f.getByRole('button', { name }));
    for (let i = 0; i < tools.length - 1; i++) expect(tools[i]!.compareDocumentPosition(tools[i + 1]!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(form.getAttribute('data-design')).toBe('action-bar');
    expect(f.getByText('ส่งแล้วแก้ได้จนหมดเวลา')).toBeTruthy();
  });

  it('ISK-199_C3_secret_send_payload', async () => {
    const baseUrl = playRoom('normal');
    const receive = vi.spyOn(mockRoom(baseUrl), 'receive');
    const f = within(await bar());
    fireEvent.change(f.getByRole('textbox', { name: 'พิมพ์สิ่งที่จะทำ' }), { target: { value: 'แอบดูกล่อง' } });
    fireEvent.click(f.getByRole('button', { name: 'การกระทำลับ' }));
    expect(f.getByRole('button', { name: 'การกระทำลับ' }).getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(f.getByRole('button', { name: 'ส่ง action' }));
    await waitFor(() => expect(receive).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ type: 'action', text: 'แอบดูกล่อง', visibility: 'secret' })));
  });

  it('ISK-199_C4_warning_chips_inside_bar', async () => {
    playRoom('normal');
    const form = await bar();
    const drowsy = within(form).getByText('ง่วงซึมทั้งวัน: ทอยยากขึ้น เหนื่อยขึ้นทุก action');
    expect(form.contains(drowsy)).toBe(true);
    const open = within(form).getByText(/^เปิดเผย/);
    expect(form.contains(open)).toBe(true);
    expect(form.getAttribute('data-design')).toBe('action-bar');
    cleanup();
    playRoom('design-play');
    const other = await bar();
    expect(within(other).getByText(/^เปิดเผย/)).toBeTruthy();
    expect(within(other).queryByText(/ง่วงซึม/)).toBeNull();
  });
});
