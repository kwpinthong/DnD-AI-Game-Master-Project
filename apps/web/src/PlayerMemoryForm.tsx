import { useId } from 'react';
import { playerMemoryText as t } from './ui/strings.ts';

/**
 * ISK-099: the Player_Memory set (one object, ISK-098) as three number boxes. Like the other game data forms it only
 * edits the value in the editor; the server checks the save too. A box that is not a whole number stays in the value
 * as the typed text, so the editor sees it (`memoryProblems`) and does not send it.
 */

type Obj = Record<string, unknown>;

const FIELDS = [
  { key: 'maxChars', label: t.settings.maxChars, min: 2_000, max: 30_000, def: 10_000 },
  { key: 'maxTopics', label: t.settings.maxTopics, min: 1, max: 12, def: 6 },
  { key: 'promptTokens', label: t.settings.promptTokens, min: 500, max: 8_000, def: 2_500 },
] as const;

const fmt = (n: number) => n.toLocaleString('en-US');

/** The value as the settings object, or undefined when it is not one (then only the raw JSON box is shown). */
export const memoryOf = (value: unknown): Obj | undefined => (typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Obj) : undefined);

/** The boxes that are not a whole number in range, key → message (none = fine to send). */
export function memoryProblems(value: Obj): Record<string, string> {
  const problems: Record<string, string> = {};
  for (const f of FIELDS) {
    const v = value[f.key];
    if (typeof v !== 'number' || !Number.isInteger(v) || v < f.min || v > f.max) problems[f.key] = t.settings.range(fmt(f.min), fmt(f.max));
  }
  return problems;
}

export function PlayerMemoryForm({ value, problems, onChange }: { value: Obj; problems: Readonly<Record<string, string>>; onChange: (value: Obj) => void }) {
  const id = useId();
  const own = memoryProblems(value);
  return (
    <fieldset className="gdata__record">
      <legend>{t.settings.legend}</legend>
      <p>{t.settings.effect}</p>
      {FIELDS.map((f) => {
        const problem = own[f.key] ?? problems[f.key];
        const shown = value[f.key];
        return (
          <div key={f.key} className="gdata__field">
            <label htmlFor={`${id}${f.key}`}>{f.label}</label>
            <input
              id={`${id}${f.key}`}
              inputMode="numeric"
              autoComplete="off"
              value={typeof shown === 'number' ? String(shown) : typeof shown === 'string' ? shown : ''}
              aria-invalid={problem ? true : undefined}
              aria-describedby={`${id}${f.key}h`}
              onChange={(e) => {
                const text = e.target.value.replace(/,/g, '').trim();
                onChange({ ...value, [f.key]: /^\d{1,9}$/.test(text) ? Number(text) : e.target.value });
              }}
            />
            <small id={`${id}${f.key}h`}>{t.settings.hint(fmt(f.def), fmt(f.min), fmt(f.max))}</small>
            {problem && <small role="alert" className="gdata__problem">{problem}</small>}
          </div>
        );
      })}
    </fieldset>
  );
}
