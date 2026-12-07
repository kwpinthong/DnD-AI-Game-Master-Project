import type { NpcDialogueLevel } from '@isekai/protocol';
import { RadioCards } from './RadioCards.tsx';
import { npcDialogueText } from './ui/strings.ts';

/** GEN-127: น้อย / ปกติ / เยอะ with a line each; used by the create form (ISK-019: the lobby only shows the level). */
export function NpcDialoguePicker({
  value,
  onChange,
}: {
  value: NpcDialogueLevel;
  onChange: (level: NpcDialogueLevel) => void;
}) {
  return <RadioCards name="npcDialogue" legend={npcDialogueText.group} options={npcDialogueText.levels} value={value} onChange={onChange} />;
}
