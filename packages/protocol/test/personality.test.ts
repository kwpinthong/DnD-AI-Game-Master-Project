import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { PersonalityOptions, composePersonality, randomPersonality } from '../src/index.ts';
import { CONTRACT_FIXTURES } from '../src/contract/index.ts';

// ISK-189: the Personality_Options data set + the helpers the random-personality button uses.
const row = (category: string, id: string, text = 'x', hidden?: boolean) => ({ category, id, text, ...(hidden === undefined ? {} : { hidden }) });
const base = () => ['trait', 'fear', 'goal', 'quirk'].map((c) => row(c, 'a'));
const issues = (v: unknown) => {
  const r = PersonalityOptions.safeParse(v);
  return r.success ? null : r.error.issues.map((i) => ({ path: i.path, message: i.message }));
};

describe('ISK-189 personality options', () => {
  it('ISK-189_C1_seed_file', () => {
    const file = JSON.parse(readFileSync(resolve(import.meta.dirname, '../../../apps/server/assets/personality-options.json'), 'utf8')) as { category: string; id: string; text: string; hidden?: boolean }[];
    const npcs = JSON.parse(readFileSync(resolve(import.meta.dirname, '../../../apps/server/assets/npc.json'), 'utf8')) as { name: string; aliases: string[]; trueName: string }[];
    expect(PersonalityOptions.safeParse(file).success).toBe(true);
    expect(file).toHaveLength(48);
    for (const c of ['trait', 'fear', 'goal', 'quirk']) {
      const rows = file.filter((r) => r.category === c);
      expect(rows).toHaveLength(12);
      expect(new Set(rows.map((r) => r.id)).size).toBe(12);
    }
    expect(file.every((r) => [...r.text].length >= 1 && [...r.text].length <= 120)).toBe(true);
    expect(file.filter((r) => r.hidden)).toHaveLength(0);
    const names = npcs.flatMap((n) => [n.name, n.name.split(' (')[0]!, n.trueName, ...n.aliases.filter((a) => [...a].length >= 3)]).filter((s) => s.length > 0);
    expect(names.length).toBeGreaterThan(10);
    const leaks = file.flatMap((r) => names.filter((n) => r.text.includes(n)).map((n) => `${r.id}:${n}`));
    expect(leaks).toEqual([]);
  });

  it('ISK-189_C2_rejects', () => {
    expect(issues(base())).toBeNull();
    expect(issues([row('trait', 'a'), row('trait', 'a'), row('fear', 'a'), row('goal', 'a'), row('quirk', 'a')])).toEqual([{ path: [1, 'id'], message: 'id a ซ้ำในหมวด trait' }]);
    expect(issues(base().map((r, i) => (i === 0 ? { ...r, text: '' } : r)))).not.toBeNull();
    expect(issues(base().map((r, i) => (i === 0 ? { ...r, text: 'ก'.repeat(120) } : r)))).toBeNull();
    expect(issues(base().map((r, i) => (i === 0 ? { ...r, text: 'ก'.repeat(121) } : r)))).not.toBeNull();
    expect(issues([...base(), row('mood', 'z')])).not.toBeNull();
    expect(issues(base().map((r) => (r.category === 'fear' ? { ...r, hidden: true } : r)))).toEqual([{ path: [], message: 'หมวด fear ต้องมีค่าที่ไม่ซ่อนอย่างน้อย 1 ค่า' }]);
    expect(issues([...base(), row('trait', 'b')])).toBeNull();
  });

  it('ISK-189_C3_compose_random', () => {
    expect(composePersonality({ trait: 'A', fear: 'B', goal: 'C', quirk: 'D' })).toBe('A B C D');
    const cats = CONTRACT_FIXTURES.PersonalityOptionsResponse[0]!.categories;
    expect(randomPersonality(cats, () => 0)).toBe('ใจเย็น กลัวความมืด อยากกลับบ้าน ชอบนับก้าว');
    expect(randomPersonality(cats, () => 0.999)).toBe('ขี้โมโห กลัวน้ำลึก อยากเป็นที่ยอมรับ ฮัมเพลงตอนกังวล');
  });
});
