import { describe, expect, it } from 'vitest';
import { checkNarration, containsName } from '../src/gm/check.ts';
import type { NarrationContext } from '../src/gm/context.ts';

/**
 * Q-152: the real-name check of a narration matches a name as a whole word after NFC + trim, so a
 * short name inside a longer Thai word (ลิน in คลินิก) is not a leak, while the name before or after
 * other Thai words with no space (Thai has none) still is.
 */
describe('Q-152 real-name check by whole word', () => {
  it('a short name inside a longer word is not a match', () => {
    expect(containsName('เธอเดินไปคลินิกหัวมุม', 'ลิน')).toBe(false);
    expect(containsName('ร้านคลินิก', 'ลิน')).toBe(false);
    expect(containsName('คืนนี้ดารานับร้อยดวง', 'ดา')).toBe(false);
  });

  it('the name as its own word matches, with or without spaces around it', () => {
    expect(containsName('คุยกับลินแล้ว', 'ลิน')).toBe(true);
    expect(containsName('ลินเดินไปตลาด', 'ลิน')).toBe(true);
    expect(containsName('ทักทาย ลิน ที่ประตู', 'ลิน')).toBe(true);
    expect(containsName('คุยกับดาริน', 'ดาริน')).toBe(true);
    expect(containsName('ดารินยิ้ม', 'ดาริน')).toBe(true);
    expect(containsName('เมฆาวิ่งหนี', 'เมฆา')).toBe(true);
    expect(containsName('พบกับ Lin ที่ท่าเรือ', 'Lin')).toBe(true);
    expect(containsName('Linda waves', 'Lin')).toBe(false);
  });

  it('text and name are compared after NFC and trim', () => {
    // A decomposed name (e + combining acute) is the same name as the composed one after NFC.
    expect(containsName('met Zoé at the gate', 'Zoé')).toBe(true);
    expect(containsName('met Zoé at the gate', 'Zoé')).toBe(true);
    expect(containsName('คุยกับลิน', '  ลิน  ')).toBe(true);
    expect(containsName('คุยกับลิน', '   ')).toBe(false);
  });

  // GEN-106 (Q-228, C7): player names are now stored NFC, so a quoted ำ name matches whole.
  it('a stored NFC name with ำ is still caught in narration', () => {
    expect(containsName('เธอเรียกคำแก้วมาที่ประตู', 'คำแก้ว')).toBe(true);  });

  it('checkNarration flags a whole-word name and lets คลินิก through', () => {
    const ctx: NarrationContext = {
      kind: 'gm_narration',
      audience: { player: 'r1' },
      turn: { day: 1, phase: 'EOSORIA', turn: 1 },
      place: { id: 'inn', name: 'โรงเตี๊ยม' },
      cast: [{ ref: 'r1', looks: 'หญิงผ้าคลุมเทา', title: '', self: true, karmaBand: 0 }],
      npcs: [],
      answers: [],
      privateLines: false,
      beats: [{ actionId: 'act-1', kind: 'own_action', actor: 'r1', text: 'เดิน', result: 'success', target: null, targetNpc: null, moved: null, items: [] }],
      journal: null,
    };
    const codes = (text: string) => checkNarration(ctx, { segments: [{ actionId: 'act-1', text }] }, ['ลิน']).map((e) => e.code);
    expect(codes('{{p:r1}} เดินไปคลินิกหัวมุม')).toEqual([]);
    expect(codes('{{p:r1}} เดินไปหาลินที่คลินิก')).toEqual(['name_leak']);
  });
});

/** ISK-100: the reader's own arrival is told in `arrival`, never as a segment (ISK-026). */
describe('ISK-100 checkNarration of the reader\'s own arrival', () => {
  const arrivalBeat = { actionId: 'arrival:r1', kind: 'arrival' as const, actor: 'r1', text: 'มาถึงน้ำพุ', result: 'scene' as const, target: null, targetNpc: null, moved: null, items: [] };
  const ownBeat = { actionId: 'act-1', kind: 'own_action' as const, actor: 'r1', text: 'เดิน', result: 'success' as const, target: null, targetNpc: null, moved: null, items: [] };
  const base: NarrationContext = {
    kind: 'gm_narration',
    audience: { player: 'r1' },
    turn: { day: 1, phase: 'EOSORIA', turn: 1 },
    place: { id: 'fountain', name: 'น้ำพุ' },
    cast: [{ ref: 'r1', looks: 'หญิงผ้าคลุมเทา', title: '', self: true, karmaBand: 0 }],
    npcs: [],
    answers: [],
    privateLines: false,
    beats: [ownBeat],
    journal: null,
  };
  const arrived: NarrationContext = {
    ...base,
    beats: [ownBeat, arrivalBeat],
    arrival: { place: { id: 'fountain', name: 'น้ำพุ', description: 'น้ำพุหิน' }, phase: 'EOSORIA', weather: null, npcs: [], players: [] },
  };
  const act = { actionId: 'act-1', text: '{{p:r1}} เดิน' };

  it('ISK-100_C2_arrival_segment: a segment for the own arrival beat is an error', () => {
    const errors = checkNarration(arrived, { segments: [act, { actionId: 'arrival:r1', text: 'ถึงแล้ว' }], arrival: 'ถึงน้ำพุแล้ว' }, []);
    expect(errors.map((e) => e.code)).toEqual(['arrival_segment']);
  });

  it('ISK-100_C3_arrival_name_leak: a forbidden real name in arrival is a name_leak at path arrival', () => {
    const errors = checkNarration(arrived, { segments: [act], arrival: 'ที่น้ำพุมีลินยืนอยู่' }, ['ลิน']);
    expect(errors.map((e) => [e.code, e.path])).toEqual([['name_leak', 'arrival']]);
  });

  it('ISK-100_C4_arrival_not_arrived: arrival set when the reader did not arrive is unknown_action', () => {
    const errors = checkNarration(base, { segments: [act], arrival: 'ถึงน้ำพุแล้ว' }, []);
    expect(errors.map((e) => e.code)).toEqual(['unknown_action']);
  });

  it('ISK-100_C5_arrival_missing: the reader arrived but no arrival is missing_beat', () => {
    const errors = checkNarration(arrived, { segments: [act] }, []);
    expect(errors.map((e) => [e.code, e.path])).toEqual([['missing_beat', 'arrival']]);
  });
});
