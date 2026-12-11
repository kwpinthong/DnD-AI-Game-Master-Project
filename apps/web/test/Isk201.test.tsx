// ISK-201: the skill dialog of the desktop action bar as mockup P2 (rows with a kind chip, a rank and a state).
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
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

const NAMES = ['Blessing of Hearth', 'Luminous Strike', 'Ward of Light', 'Glare of Truth', 'Clear Horizon', 'Calculated Blow'];

async function openDialog() {
  render(<PlayRoom apiBaseUrl={mockBaseUrl('design-play', `i201-${++cell}`)} token={MOCK_TOKEN} onBack={noop} onGameList={noop} onNeedCharacter={noop} onSessionLost={noop} />);
  const form = within(await screen.findByRole('form', { name: 'ส่ง action' }));
  await screen.findByText('เชื่อมต่อแล้ว');
  const opener = form.getByRole('button', { name: 'ใช้สกิล' });
  fireEvent.click(opener);
  return { form, opener, dialog: within(screen.getByRole('dialog', { name: 'เลือกสกิลที่จะใช้' })) };
}

describe('ISK-201', () => {
  it('ISK-201_C1_rows_kind_rank_state', async () => {
    const { dialog } = await openDialog();
    const rows = dialog.getAllByRole('listitem');
    expect(rows.length).toBe(6);
    expect(rows.map((r) => within(r).getByRole('button').getAttribute('aria-label'))).toEqual(NAMES);
    const row = (name: string) => dialog.getByRole('button', { name });

    const blessing = row('Blessing of Hearth');
    expect(within(blessing).getByText('บัฟ')).toBeTruthy();
    expect(within(blessing).getByText('B')).toBeTruthy();
    expect(within(blessing).getByText('ติดตัว')).toBeTruthy();
    expect(blessing.getAttribute('aria-disabled')).toBe('true');

    const strike = row('Luminous Strike');
    expect(within(strike).getByText('โจมตี')).toBeTruthy();
    expect(within(strike).getByText('ใช้ได้')).toBeTruthy();
    expect(strike.getAttribute('aria-disabled')).not.toBe('true');

    const glare = row('Glare of Truth');
    expect(within(glare).getByText('ดีบัฟ')).toBeTruthy();
    expect(within(glare).getByText('ใช้แล้ววันนี้')).toBeTruthy();
    expect(glare.getAttribute('aria-disabled')).toBe('true');
  });

  it('ISK-201_C2_pick_use_and_escape', async () => {
    const { form, opener, dialog } = await openDialog();
    // a Passive row does nothing: the dialog stays open and there is no [ใช้ ...]
    fireEvent.click(dialog.getByRole('button', { name: 'Blessing of Hearth' }));
    expect(screen.getByRole('dialog', { name: 'เลือกสกิลที่จะใช้' })).toBeTruthy();
    expect(dialog.queryByRole('button', { name: 'ใช้ Blessing of Hearth' })).toBeNull();
    // a ready row shows the detail and [ใช้ <ชื่อ>] as in ISK-177
    fireEvent.click(dialog.getByRole('button', { name: 'Luminous Strike' }));
    fireEvent.click(dialog.getByRole('button', { name: 'ใช้ Luminous Strike' }));
    expect(screen.queryByRole('dialog', { name: 'เลือกสกิลที่จะใช้' })).toBeNull();
    expect((form.getByRole('textbox', { name: 'พิมพ์สิ่งที่จะทำ' }) as HTMLTextAreaElement).value.startsWith('ใช้ Luminous Strike: ')).toBe(true);
    // Escape and [×] close it and give the focus back to [ใช้สกิล]
    fireEvent.click(opener);
    expect(screen.getByRole('dialog', { name: 'เลือกสกิลที่จะใช้' })).toBeTruthy();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: 'เลือกสกิลที่จะใช้' })).toBeNull();
    expect(document.activeElement).toBe(opener);
    fireEvent.click(opener);
    fireEvent.click(within(screen.getByRole('dialog', { name: 'เลือกสกิลที่จะใช้' })).getByRole('button', { name: 'ปิด' }));
    expect(screen.queryByRole('dialog', { name: 'เลือกสกิลที่จะใช้' })).toBeNull();
    expect(document.activeElement).toBe(opener);
  });
});
