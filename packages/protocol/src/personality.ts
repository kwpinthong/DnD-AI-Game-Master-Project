import { z } from 'zod';

/**
 * ISK-189: the random-personality pool. The game data set Personality_Options (admin editable) holds short Thai
 * phrases in four categories; the player's button picks one per category and joins them into one paragraph.
 * The order of PERSONALITY_CATEGORIES is the order in the paragraph.
 */
export const PERSONALITY_CATEGORIES = ['trait', 'fear', 'goal', 'quirk'] as const;
export type PersonalityCategory = (typeof PERSONALITY_CATEGORIES)[number];
export const PERSONALITY_OPTION_MAX_LENGTH = 120;

/** One phrase of the pool. `hidden`: not offered to the button any more. */
export const PersonalityOption = z.strictObject({
  category: z.enum(PERSONALITY_CATEGORIES),
  id: z.string().regex(/^[a-z][a-z0-9-]*$/, 'id เป็นตัวพิมพ์เล็ก a-z 0-9 -'),
  text: z.string().trim().min(1, 'text ต้องไม่ว่าง').max(PERSONALITY_OPTION_MAX_LENGTH, `text ยาวได้ไม่เกิน ${PERSONALITY_OPTION_MAX_LENGTH} ตัวอักษร`),
  hidden: z.boolean().optional(),
});
export type PersonalityOption = z.infer<typeof PersonalityOption>;

/** The Personality_Options data set: ids unique per category, every category with at least one phrase offered. */
export const PersonalityOptions = z.array(PersonalityOption).superRefine((options, ctx) => {
  const seen = new Set<string>();
  options.forEach((o, i) => {
    const key = `${o.category}:${o.id}`;
    if (seen.has(key)) ctx.addIssue({ code: 'custom', path: [i, 'id'], message: `id ${o.id} ซ้ำในหมวด ${o.category}` });
    seen.add(key);
  });
  for (const category of PERSONALITY_CATEGORIES) {
    if (!options.some((o) => o.category === category && !o.hidden)) ctx.addIssue({ code: 'custom', path: [], message: `หมวด ${category} ต้องมีค่าที่ไม่ซ่อนอย่างน้อย 1 ค่า` });
  }
});

const Choice = z.strictObject({ id: z.string(), text: z.string() });
/** 200 from GET /api/personality-options (no login): the phrases offered to the button, per category, in file order. */
export const PersonalityOptionsResponse = z.strictObject({
  categories: z.strictObject(Object.fromEntries(PERSONALITY_CATEGORIES.map((c) => [c, z.array(Choice)])) as Record<PersonalityCategory, z.ZodArray<typeof Choice>>),
});
export type PersonalityOptionsResponse = z.infer<typeof PersonalityOptionsResponse>;
export type PersonalityChoices = PersonalityOptionsResponse['categories'];

/** The data set grouped per category in file order, hidden phrases left out. */
export function personalityChoices(options: readonly PersonalityOption[]): PersonalityChoices {
  const of = (category: PersonalityCategory) => options.filter((o) => o.category === category && !o.hidden).map(({ id, text }) => ({ id, text }));
  return { trait: of('trait'), fear: of('fear'), goal: of('goal'), quirk: of('quirk') };
}

/** The four picks as one paragraph: categories in PERSONALITY_CATEGORIES order, one space between (at most 4 x 120 + 3). */
export function composePersonality(picks: Readonly<Record<PersonalityCategory, string>>): string {
  return PERSONALITY_CATEGORIES.map((c) => picks[c]).join(' ');
}

/** One random phrase per category (`random` in [0, 1)), joined by `composePersonality`. */
export function randomPersonality(categories: PersonalityChoices, random: () => number = Math.random): string {
  const pick = (c: PersonalityCategory) => categories[c][Math.floor(random() * categories[c].length)]!.text;
  return composePersonality({ trait: pick('trait'), fear: pick('fear'), goal: pick('goal'), quirk: pick('quirk') });
}
