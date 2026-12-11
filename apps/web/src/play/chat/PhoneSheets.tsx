import { fallbackIcon, type InventoryEntry, type StatusView } from '@isekai/protocol';
import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { GameIcon, playText } from '../../ui/index.ts';
import { skillArt, statusArt, statusKind } from '../../ui/gen-art.ts';
import { SkillDetail } from '../SelfColumn.tsx';
import { CAT_CLASS } from './SkillDialog.tsx';

const sheet = playText.skillSheet;

/**
 * ISK-202 (mockup M2): the phone's sheet. It sits at the bottom of the room's frame (the nearest `position: relative`, the
 * phone frame), over a dimmed backdrop. Esc and a press on the backdrop close it; the focus goes to the element marked
 * `data-autofocus` (else the sheet) and comes back to `returnTo` when it closes.
 * shortcut: no focus trap (like BottomSheet): the backdrop covers the page behind; add one if a sheet ever holds a form.
 */
function PhoneSheet({ label, design, onClose, returnTo, children }: { label: string; design: string; onClose: () => void; returnTo: RefObject<HTMLElement | null>; children: ReactNode }) {
  const panel = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const from = returnTo.current;
    (panel.current?.querySelector<HTMLElement>('[data-autofocus]') ?? panel.current)?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close.current();
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      from?.focus();
    };
  }, [returnTo]);
  return (
    <div className="phone-sheet">
      <div className="phone-sheet__backdrop" onClick={onClose} />
      <div ref={panel} className="phone-sheet__panel" role="dialog" aria-modal="true" aria-label={label} data-design={design} tabIndex={-1}>
        <span className="phone-sheet__grab" aria-hidden="true" />
        {children}
      </div>
    </div>
  );
}

/**
 * The list "สกิลของเจ้า" (M2): a row per skill (picture, name, the chip of its kind, the first line of its words). `focusId` is
 * the skill whose icon was pressed: its row has the focus. A press on a row shows its words and [ใช้ <สกิล>] under the list.
 */
export function SkillSheet({ skills, focusId, onUse, onClose, returnTo }: { skills: readonly InventoryEntry[]; focusId: string; onUse: ((name: string) => void) | null; onClose: () => void; returnTo: RefObject<HTMLElement | null> }) {
  const [pick, setPick] = useState<string | null>(null);
  const chosen = skills.find((s) => s.id === pick);
  return (
    <PhoneSheet label={sheet.title} design="skill-sheet" onClose={onClose} returnTo={returnTo}>
      <h2 className="phone-sheet__title">{sheet.title}</h2>
      <ul className="skill-sheet__list">
        {skills.map((s) => (
          <li key={s.id}>
            <button type="button" className="skill-sheet__row" aria-label={s.name} aria-pressed={pick === s.id} data-autofocus={s.id === focusId ? '' : undefined} onClick={() => setPick(s.id)}>
              <GameIcon icon={s.icon} label={s.name} size={52} fallback={fallbackIcon(s)} art={skillArt(s.name) ?? undefined} />
              <span className="skill-sheet__text">
                <span className="skill-sheet__line">
                  <strong>{s.name}</strong>
                  <span className="skill-dlg__cat" data-cat={CAT_CLASS[s.category]}>{sheet.category[s.category] ?? s.category}</span>
                </span>
                <span className="skill-sheet__desc">{s.description}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
      {chosen && <SkillDetail skill={chosen} onUse={onUse} close={onClose} />}
    </PhoneSheet>
  );
}

/** The kind of a status as gen-v1-index.json says (buff / debuff / curse), else the server's two. */
const kindOf = (s: StatusView) => statusKind(s.label) ?? s.kind;

/**
 * A status chip of the row under the header (M1) with its picture; a press opens "the why" (M2): the big picture, the name,
 * the chip of its kind, what it does and [ปิด]. The server never says where a status came from, so there is no "มาจาก:" line
 * (an empty line keeps the sheet as high as the board's).
 */
export function PhoneStatusChip({ status }: { status: StatusView }) {
  const [open, setOpen] = useState(false);
  const btn = useRef<HTMLButtonElement>(null);
  const kind = kindOf(status);
  const art = statusArt(status.label);
  const picture = (size: number) => (art ? <img src={art} alt="" width={size} height={size} /> : <GameIcon icon={status.icon} label="" size={size} fallback={fallbackIcon({ status: status.kind })} />);
  return (
    <li>
      <button ref={btn} type="button" className="phone-chip" aria-label={status.label} aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(true)}>
        <span className="chat-status" data-kind={kind}>
          {picture(22)}
          {status.label}
        </span>
      </button>
      {open && (
        <PhoneSheet label={status.label} design="status-sheet" onClose={() => setOpen(false)} returnTo={btn}>
          <div className="status-sheet__top">
            <span className="status-sheet__pic">{picture(64)}</span>
            <div>
              <h2 className="phone-sheet__title phone-sheet__title--big">{status.label}</h2>
              <span className="chat-status status-sheet__kind" data-kind={kind}>{sheet.statusKind[kind] ?? kind}</span>
            </div>
          </div>
          {status.description && <p className="status-sheet__text">{status.description}</p>}
          <p className="status-sheet__from" />
          <button type="button" className="phone-sheet__close" onClick={() => setOpen(false)}>
            {playText.chat.bar.close}
          </button>
        </PhoneSheet>
      )}
    </li>
  );
}
