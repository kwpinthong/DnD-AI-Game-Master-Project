import { useEffect, useState, type InputHTMLAttributes } from 'react';

/**
 * GEN-172: small inputs and helpers shared by the data editor forms (ISK-123: NPC / NPC_Schedule moved to the table
 * editor in game-data/; Voice and Player_Memory keep their own forms, which use these).
 */

export const asList = (v: unknown): string[] => (Array.isArray(v) ? v.map(String) : []);
const parseList = (text: string, sep = ',') => text.split(sep).map((s) => s.trim()).filter(Boolean);

/** The server's problems at `at` and below it ("[1].periods" takes "[1].periods[0]"). */
export function problemAt(fields: Readonly<Record<string, string>>, at: string): string | undefined {
  const found = Object.entries(fields).filter(([path]) => path === at || path.startsWith(`${at}[`) || path.startsWith(`${at}.`));
  return found.length > 0 ? found.map(([path, message]) => `${path}: ${message}`).join('; ') : undefined;
}

/** A comma list typed as text: the draft keeps what is typed ("a, "), the row gets the parsed list. */
export function ListInput({ value, onChange, ...input }: { value: string[]; onChange: (v: string[]) => void } & Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'>) {
  const [draft, setDraft] = useState(value.join(', '));
  useEffect(() => {
    if (JSON.stringify(parseList(draft)) !== JSON.stringify(value)) setDraft(value.join(', '));
  }, [value]);
  return (
    <input
      {...input}
      value={draft}
      onChange={(e) => {
        setDraft(e.target.value);
        onChange(parseList(e.target.value));
      }}
    />
  );
}

/** GEN-192: a list one item per line (items that may hold a comma, e.g. catchphrases). */
export function LinesInput({ value, onChange, ...input }: { value: string[]; onChange: (v: string[]) => void; id: string }) {
  const [draft, setDraft] = useState(value.join('\n'));
  useEffect(() => {
    if (JSON.stringify(parseList(draft, '\n')) !== JSON.stringify(value)) setDraft(value.join('\n'));
  }, [value]);
  return (
    <textarea
      {...input}
      rows={2}
      value={draft}
      onChange={(e) => {
        setDraft(e.target.value);
        onChange(parseList(e.target.value, '\n'));
      }}
    />
  );
}
