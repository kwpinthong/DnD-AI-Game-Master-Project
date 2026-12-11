// ISK-205: picking a ready skill row moves the focus to [ใช้ <สกิล>]; a Passive row leaves the focus on the dialog.
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { installMock, MOCK_TOKEN, mockBaseUrl } from '../src/mock/install.ts';
import { PlayRoom } from '../src/PlayRoom.tsx';

const noop = () => {};
let uninstall: () => void;

beforeEach(() => {
  localStorage.clear();
  uninstall = installMock({ timeScale: 0.01, latencyMs: 0 });
});
afterEach(() => {
  cleanup();
  uninstall();
});

describe('ISK-205', () => {
  it('ISK-205_C4_focus_use_button', async () => {
    render(<PlayRoom apiBaseUrl={mockBaseUrl('design-play', 'i205')} token={MOCK_TOKEN} onBack={noop} onGameList={noop} onNeedCharacter={noop} onSessionLost={noop} />);
    const form = within(await screen.findByRole('form', { name: 'ส่ง action' }));
    await screen.findByText('เชื่อมต่อแล้ว');
    fireEvent.click(form.getByRole('button', { name: 'ใช้สกิล' }));
    const el = screen.getByRole('dialog', { name: 'เลือกสกิลที่จะใช้' });
    const dialog = within(el);
    expect(document.activeElement).toBe(el);
    fireEvent.click(dialog.getByRole('button', { name: 'Blessing of Hearth' }));
    expect(dialog.queryByRole('button', { name: 'ใช้ Blessing of Hearth' })).toBeNull();
    expect(document.activeElement).toBe(el);
    fireEvent.click(dialog.getByRole('button', { name: 'Luminous Strike' }));
    expect(document.activeElement).toBe(dialog.getByRole('button', { name: 'ใช้ Luminous Strike' }));
  });
});
