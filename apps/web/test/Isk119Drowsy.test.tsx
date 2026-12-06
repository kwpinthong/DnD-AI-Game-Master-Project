import type { CharacterView, StatusView } from '@isekai/protocol';
import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { SelfStatus } from '../src/play/SelfColumn.tsx';

/** ISK-119 C8: the drowsy flag of the socket shows the chip at once, with the row of the Status set, never twice. */

const drowsyRow: StatusView = { label: 'ง่วงซึม', kind: 'debuff', description: 'ง่วงซึมทั้งวัน: ทอยยากขึ้น', icon: { kind: 'builtin', name: 'fx-sleep' } };
const character: CharacterView = {
  name: 'ลิน',
  appearance: 'หญิงผ้าคลุมเทา',
  personality: '',
  avatarId: null,
  appearanceTraits: null,
  hp: { current: 20, max: 30 },
  stamina: { current: 20, max: 30 },
  coins: 3,
  socialTitle: 'คนแปลกหน้า',
  conduct: 'วายร้ายฝึกหัด',
  statuses: [],
  strength: null,
  weakness: null,
  editable: false,
};

const chips = () => within(screen.getByRole('list', { name: 'สถานะ' })).getAllByRole('listitem');

describe('ISK-119 C8 chip', () => {
  it('ISK-119_C8_chip: drowsy=true from the socket shows one ง่วงซึม chip with the row text, also when the character has it already', () => {
    const { rerender } = render(<SelfStatus character={character} secret="วันนี้เหลือ 1" drowsy={false} drowsyStatus={null} />);
    expect(screen.queryByRole('list', { name: 'สถานะ' })).toBeNull();
    rerender(<SelfStatus character={character} secret="วันนี้เหลือ 1" drowsy drowsyStatus={drowsyRow} />);
    expect(chips().map((li) => li.textContent)).toEqual(['ง่วงซึม']);
    expect(chips()[0]!.getAttribute('title')).toBe(drowsyRow.description);
    rerender(<SelfStatus character={{ ...character, statuses: [drowsyRow] }} secret="วันนี้เหลือ 1" drowsy drowsyStatus={drowsyRow} />);
    expect(chips().map((li) => li.textContent)).toEqual(['ง่วงซึม']);
  });
});
