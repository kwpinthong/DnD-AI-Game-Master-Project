import { z } from 'zod';

/** ISK-118: the icon of a status, skill or item: one of the built-in set, or an uploaded image (id = sha-256 hex of the file). */
export const BUILTIN_ICON_NAMES = [
  'fx-buff',
  'fx-debuff',
  'fx-active',
  'fx-passive',
  'fx-poison',
  'fx-fear',
  'fx-sleep',
  'fx-shield',
  'fx-heal',
  'fx-curse',
  'fx-blessing',
  'fx-stun',
  'fx-bleed',
  'fx-burn',
  'fx-freeze',
  'fx-speed',
  'fx-slow',
  'fx-luck',
  'fx-karma',
  'fx-stealth',
  'fx-sight',
  'fx-charm',
  'fx-rage',
  'fx-silence',
] as const;
export const BuiltinIconName = z.enum(BUILTIN_ICON_NAMES);
export type BuiltinIconName = z.infer<typeof BuiltinIconName>;

export const IconRef = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('builtin'), name: BuiltinIconName }),
  z.strictObject({ kind: z.literal('upload'), id: z.string().regex(/^[0-9a-f]{64}$/) }),
]);
export type IconRef = z.infer<typeof IconRef>;

/** Answer of POST /api/admin/images: the id to put in `{kind:'upload', id}`. */
export const ImageUploadResponse = z.strictObject({ id: z.string().regex(/^[0-9a-f]{64}$/) });
export type ImageUploadResponse = z.infer<typeof ImageUploadResponse>;

/** A status as the player sees it: words and an icon only, never a number or the time left (GEN-095). */
export const StatusView = z.strictObject({
  label: z.string(),
  kind: z.enum(['buff', 'debuff']),
  description: z.string(),
  icon: IconRef,
});
export type StatusView = z.infer<typeof StatusView>;

/** The icon used when a row has none: by status kind, or by a skill / item `triggerType` containing "Active". */
export function fallbackIcon(from: { status: 'buff' | 'debuff' } | { triggerType: string | null }): IconRef {
  const name: BuiltinIconName =
    'status' in from ? (from.status === 'buff' ? 'fx-buff' : 'fx-debuff') : from.triggerType?.includes('Active') ? 'fx-active' : 'fx-passive';
  return { kind: 'builtin', name };
}
