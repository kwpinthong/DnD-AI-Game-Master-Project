// ISK-139: character creation in 3 steps with the new look (mockup E5-E8), on the mock http.
import { AVATAR_PRESETS } from '@isekai/protocol';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CharacterScreen } from '../src/CharacterScreen.tsx';
import { LootStep } from '../src/LootStep.tsx';
import { installMock, MOCK_TOKEN, mockBaseUrl } from '../src/mock/install.ts';
import { OriginCard } from '../src/OriginCard.tsx';

const noop = () => {};
let uninstall: () => void;
let cell = 0;
const base = (scenario: string) => mockBaseUrl(scenario, `i139-${++cell}`);

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  uninstall = installMock({ timeScale: 0.01, latencyMs: 0 });
});
afterEach(() => {
  cleanup();
  uninstall();
  vi.restoreAllMocks();
});

const button = (name: string | RegExp) => screen.getByRole('button', { name }) as HTMLButtonElement;
const type = (label: string, value: string) => {
  const input = screen.getByLabelText(label);
  fireEvent.change(input, { target: { value } });
  fireEvent.blur(input);
};
const avatarGroup = () => screen.getByRole('radiogroup', { name: 'รูปตัวละคร' });
const currentStep = () => document.querySelector('[aria-current="step"]')?.textContent ?? '';

async function openCharacter(more: Partial<Parameters<typeof CharacterScreen>[0]> = {}) {
  render(<CharacterScreen apiBaseUrl={base('no-character')} token={MOCK_TOKEN} onBack={noop} onSessionLost={noop} onGameStarted={noop} {...more} />);
  await screen.findByLabelText('ชื่อจริง');
}

describe('ISK-139', () => {
  it('ISK-139_C1_avatar_grid_radio', async () => {
    await openCharacter();
    const radios = within(avatarGroup()).getAllByRole('radio');
    expect(radios).toHaveLength(12);
    radios.forEach((r, i) => expect(r.querySelector('img')!.getAttribute('alt')).toBe(AVATAR_PRESETS[i]!.alt));
    expect(radios.every((r) => r.getAttribute('aria-checked') === 'false')).toBe(true);

    fireEvent.click(radios[2]!);
    expect(within(avatarGroup()).getAllByRole('radio')[2]!.getAttribute('aria-checked')).toBe('true');
    const summary = screen.getByRole('complementary', { name: 'สรุปตัวละคร' });
    const shown = within(summary).getByRole('img', { name: AVATAR_PRESETS[2]!.alt });
    expect(shown.getAttribute('src')).toBe(radios[2]!.querySelector('img')!.getAttribute('src'));
  });

  it('ISK-139_C2_next_without_avatar', async () => {
    await openCharacter();
    type('ชื่อจริง', 'ลิน');
    type('บุคลิก', 'ช่างสังเกต พูดน้อย จำหน้าคนแม่น');
    await screen.findByRole('group', { name: 'สีผม' });
    fireEvent.click(button(/^ถัดไป/));
    const error = await within(avatarGroup()).findByRole('alert');
    expect(error.textContent).toContain('ยังไม่เลือกรูป avatar');
    expect(currentStep()).toContain('ตัวตน');
  });

  it('ISK-139_C3_loot_cards_and_validation', async () => {
    const spy = vi.spyOn(globalThis, 'fetch');
    render(<LootStep apiBaseUrl={base('no-character')} token={MOCK_TOKEN} onSessionLost={noop} />);
    const skills = await screen.findByRole('radiogroup', { name: 'เลือก skill 1 อย่าง' });
    const items = screen.getByRole('radiogroup', { name: 'เลือกไอเท็ม 1 อย่าง' });
    for (const group of [skills, items]) {
      const cards = group.querySelectorAll('label.choice');
      expect(cards.length).toBeGreaterThan(0);
      cards.forEach((card) => {
        const icon = card.querySelector('.choice__icon')!;
        const name = card.querySelector('.choice__name')!;
        expect(icon.querySelector('img, svg, [role="img"]')).toBeTruthy();
        expect(name.textContent!.length).toBeGreaterThan(0);
        expect(icon.compareDocumentPosition(name) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      });
    }
    const chooses = () => spy.mock.calls.filter(([input]) => String(input).endsWith('/loot/choose'));
    fireEvent.click(within(skills).getAllByRole('radio')[0]!);
    fireEvent.click(screen.getByRole('button', { name: 'ยืนยันของติดตัว' }));
    expect((await within(items).findByRole('alert')).textContent).toContain('กรุณาเลือกไอเท็ม 1 อย่าง');
    expect(chooses()).toHaveLength(0);

    fireEvent.click(within(items).getAllByRole('radio')[0]!);
    fireEvent.click(screen.getByRole('button', { name: 'ยืนยันของติดตัว' }));
    await waitFor(() => expect(chooses()).toHaveLength(1));
    const body = JSON.parse(String((chooses()[0]![1] as RequestInit).body)) as { skillIds: string[]; itemIds: string[] };
    expect(body.skillIds).toHaveLength(1);
    expect(body.itemIds).toHaveLength(1);
    expect(body).toEqual({ skillIds: [expect.any(String)], itemIds: [expect.any(String)] });
  });

  it('ISK-139_C4_analysing_skeleton_and_error_retry', async () => {
    // analysing: the roll never answers
    render(<LootStep apiBaseUrl={base('loot-loading')} token={MOCK_TOKEN} onSessionLost={noop} />);
    fireEvent.click(await screen.findByRole('button', { name: 'ให้ AI วิเคราะห์บุคลิก' }));
    expect(await screen.findByRole('status', { name: 'AI กำลังอ่านบุคลิกของคุณ…' })).toBeTruthy();
    cleanup();

    // error: ErrorState + 'ลองใหม่' asks again once
    const spy = vi.spyOn(globalThis, 'fetch');
    render(<LootStep apiBaseUrl={base('loot-error')} token={MOCK_TOKEN} onSessionLost={noop} />);
    fireEvent.click(await screen.findByRole('button', { name: 'ให้ AI วิเคราะห์บุคลิก' }));
    const alert = await screen.findByRole('alert');
    expect(alert.classList.contains('state--error')).toBe(true);
    const rolls = () => spy.mock.calls.filter(([input, init]) => String(input).endsWith('/api/game/character/loot') && (init as RequestInit | undefined)?.method === 'POST');
    expect(rolls()).toHaveLength(1);
    fireEvent.click(within(screen.getByRole('region', { name: 'ของติดตัว' })).getByRole('button', { name: 'ลองใหม่' }));
    await waitFor(() => expect(rolls()).toHaveLength(2));
  });

  it('ISK-139_C5_review_confirm_and_origin_rare', async () => {
    const onBack = vi.fn();
    await openCharacter({ onBack });
    type('ชื่อจริง', 'ลิน');
    type('บุคลิก', 'ช่างสังเกต พูดน้อย จำหน้าคนแม่น');
    fireEvent.click(within(avatarGroup()).getAllByRole('radio')[2]!);
    fireEvent.click(button(/^ถัดไป/));
    const loot = await screen.findByRole('region', { name: 'ของติดตัว' });
    const skills = await within(loot).findByRole('radiogroup', { name: 'เลือก skill 1 อย่าง' });
    fireEvent.click(within(skills).getAllByRole('radio')[0]!);
    fireEvent.click(within(within(loot).getByRole('radiogroup', { name: 'เลือกไอเท็ม 1 อย่าง' })).getAllByRole('radio')[0]!);
    fireEvent.click(within(loot).getByRole('button', { name: 'ยืนยันของติดตัว' }));
    await waitFor(() => expect(button('ถัดไป: ตรวจทาน').disabled).toBe(false));
    fireEvent.click(button('ถัดไป: ตรวจทาน'));

    const review = await screen.findByRole('region', { name: 'ตัวละครของคุณ' });
    expect(within(review).getAllByRole('img').length).toBeGreaterThan(0);
    expect(within(review).getByRole('list', { name: 'ลักษณะที่เลือก' }).querySelectorAll('li')).toHaveLength(6);
    const gear = within(review).getByRole('list', { name: 'ของติดตัวที่จะใช้' });
    expect(gear.textContent).toMatch(/Rank/);
    fireEvent.click(within(review).getByRole('button', { name: /ยืนยัน/ }));
    expect(onBack).toHaveBeenCalledTimes(1);

    cleanup();
    render(<OriginCard apiBaseUrl={base('origin-rare')} token={MOCK_TOKEN} onClose={noop} />);
    const card = await screen.findByRole('dialog', { name: 'จุดเกิดของคุณ' });
    expect(await within(card).findByText('หายาก')).toBeTruthy();
  });
});
