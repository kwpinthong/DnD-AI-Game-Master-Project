import { useRef, type KeyboardEvent } from 'react';
import './pregame.css';

/**
 * ISK-138: a radio group drawn as cards. The real input stays (visually hidden) so screen readers and forms
 * keep working; the label is the card. Arrow keys move the choice, as native radios do in a browser.
 */
export function RadioCards<T extends string>({
  name,
  legend,
  options,
  value,
  onChange,
  note,
}: {
  name: string;
  legend: string;
  options: readonly { value: T; label: string; hint: string }[];
  value: T | undefined;
  onChange: (value: T) => void;
  note?: string | undefined;
}) {
  const box = useRef<HTMLFieldSetElement>(null);
  function onKeyDown(event: KeyboardEvent) {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
    if (!step) return;
    event.preventDefault();
    const at = Math.max(0, options.findIndex((o) => o.value === value));
    const next = options[(at + step + options.length) % options.length]!;
    onChange(next.value);
    box.current?.querySelectorAll('input')[options.indexOf(next)]?.focus();
  }
  return (
    <fieldset className="pregame__group radio-cards" role="radiogroup" aria-label={legend} ref={box} onKeyDown={onKeyDown}>
      <legend>{legend}</legend>
      <div className="radio-cards__grid">
        {options.map((o) => (
          <label className={`radio-card${value === o.value ? ' selected' : ''}`} key={o.value}>
            <input className="sr-only" type="radio" name={name} checked={value === o.value} onChange={() => onChange(o.value)} />
            <span className="radio-card__label">{o.label}</span>
            <small className="radio-card__hint">{o.hint}</small>
          </label>
        ))}
      </div>
      {note && <p className="pregame__note">{note}</p>}
    </fieldset>
  );
}
