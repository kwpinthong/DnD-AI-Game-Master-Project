import type { GameTone } from '@isekai/protocol';
import { RadioCards } from './RadioCards.tsx';
import { toneText } from './ui/strings.ts';

/** GEN-177: tone A / B / C with a line each, like NpcDialoguePicker; `value` undefined = none picked (server default). */
export function TonePicker({
  value,
  onChange,
  note,
}: {
  value: GameTone | undefined;
  onChange: (tone: GameTone) => void;
  note?: string | undefined;
}) {
  return <RadioCards name="tone" legend={toneText.group} options={toneText.tones} value={value} onChange={onChange} note={note} />;
}
