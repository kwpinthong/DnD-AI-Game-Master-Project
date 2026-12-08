import { defaultScenario, type Scenario } from '@isekai/protocol';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ScenarioEditor } from '../src/ScenarioEditor.tsx';

/** ISK-146: scenario editor as mockup G2 (tabs, Field, sticky save, Toast). */

const PHASE_ERROR = 'ช่วงต้องเป็น EOSORIA (เช้า), SOLARION (บ่าย), HESPERION (ค่ำ) หรือ NOCTHERION (ดึก)';

function Harness({ onSave, locked = false }: { onSave: (s: Scenario) => Promise<void>; locked?: boolean }) {
  const [value, setValue] = useState(defaultScenario());
  return <ScenarioEditor value={value} onChange={setValue} onSave={onSave} locked={locked} />;
}

afterEach(cleanup);

describe('ISK-146 scenario editor', () => {
  it('ISK-146_C1_tabs', () => {
    render(<Harness onSave={async () => {}} />);
    expect(screen.getByRole('tablist')).toBeTruthy();
    const npc = screen.getByRole('tab', { name: 'NPC' });
    fireEvent.click(npc);
    expect(npc.getAttribute('aria-selected')).toBe('true');
    expect(within(screen.getByRole('tabpanel')).getByRole('group', { name: /^NPC 1:/ })).toBeTruthy();
    fireEvent.keyDown(npc, { key: 'ArrowRight' });
    expect(screen.getByRole('tab', { name: 'ตำนานลับ' }).getAttribute('aria-selected')).toBe('true');
  });

  it('ISK-146_C2_invalid_period', () => {
    const onSave = vi.fn(async () => {});
    render(<Harness onSave={onSave} />);
    const phase = screen.getAllByLabelText('ช่วง')[0]!;
    fireEvent.change(phase, { target: { value: 'BOGUS' } });
    const message = document.getElementById(phase.getAttribute('aria-describedby')!)!;
    expect(message.textContent).toBe(PHASE_ERROR);
    fireEvent.click(screen.getByRole('button', { name: 'บันทึก' }));
    expect(onSave).not.toHaveBeenCalled();
  });

  it('ISK-146_C3_save', async () => {
    let finish!: () => void;
    const onSave = vi.fn(() => new Promise<void>((r) => (finish = r)));
    render(<Harness onSave={onSave} />);
    fireEvent.change(screen.getAllByLabelText('หัวข้อ')[0]!, { target: { value: 'ชื่อใหม่' } });
    fireEvent.click(screen.getByRole('button', { name: 'บันทึก' }));
    const original = defaultScenario();
    original.timeline[0]!.title = 'ชื่อใหม่';
    expect(onSave).toHaveBeenCalledWith(original);
    await waitFor(() => expect((screen.getByRole('button', { name: /บันทึก/ }) as HTMLButtonElement).disabled).toBe(true));
    finish();
    expect((await screen.findByRole('status')).textContent).toContain('บันทึก');
  });

  it('ISK-146_C4_locked', () => {
    render(<Harness onSave={async () => {}} locked />);
    expect(screen.queryByRole('button', { name: 'บันทึก' })).toBeNull();
    for (const el of [...screen.getAllByRole('textbox'), ...screen.getAllByRole('combobox'), ...screen.getAllByRole('spinbutton')]) {
      expect((el as HTMLInputElement).disabled).toBe(true);
    }
  });
});
