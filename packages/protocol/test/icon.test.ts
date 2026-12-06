import { describe, expect, it } from 'vitest';
import { BUILTIN_ICON_NAMES, IconRef, StatusView, fallbackIcon } from '../src/index.ts';

// ISK-118: the icon of a status / skill / item.

const icon = { kind: 'builtin', name: 'fx-fear' } as const;

describe('ISK-118 icon', () => {
  it('ISK-118_C1_iconref: builtin names and 64 lower-case hex ids pass, the rest fail', () => {
    expect(BUILTIN_ICON_NAMES).toHaveLength(24);
    expect(IconRef.safeParse({ kind: 'builtin', name: 'fx-poison' }).success).toBe(true);
    expect(IconRef.safeParse({ kind: 'builtin', name: 'fx-nope' }).success).toBe(false);
    expect(IconRef.safeParse({ kind: 'upload', id: 'a'.repeat(64) }).success).toBe(true);
    expect(IconRef.safeParse({ kind: 'upload', id: 'a'.repeat(63) }).success).toBe(false);
    expect(IconRef.safeParse({ kind: 'upload', id: `A${'a'.repeat(63)}` }).success).toBe(false);
  });

  it('ISK-118_C2_fallback: by status kind, and by "Active" in triggerType', () => {
    const name = (from: Parameters<typeof fallbackIcon>[0]) => (fallbackIcon(from) as { name: string }).name;
    expect(name({ status: 'buff' })).toBe('fx-buff');
    expect(name({ status: 'debuff' })).toBe('fx-debuff');
    expect(name({ triggerType: 'Active' })).toBe('fx-active');
    expect(name({ triggerType: 'Passive + Active' })).toBe('fx-active');
    expect(name({ triggerType: 'Passive' })).toBe('fx-passive');
    expect(name({ triggerType: null })).toBe('fx-passive');
  });

  it('ISK-118_C4_strict_value: a StatusView with a number is refused', () => {
    const view = { label: 'หวาดกลัว', kind: 'debuff', description: '', icon };
    expect(StatusView.safeParse(view).success).toBe(true);
    expect(StatusView.safeParse({ ...view, value: -3 }).success).toBe(false);
    expect(StatusView.safeParse({ ...view, turns: 2 }).success).toBe(false);
  });
});
