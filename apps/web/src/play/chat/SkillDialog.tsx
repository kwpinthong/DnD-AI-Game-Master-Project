import { fallbackIcon, type InventoryEntry } from '@isekai/protocol';
import { useEffect, useRef, useState, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { GameIcon, playText, uiText } from '../../ui/index.ts';
import { skillArt } from '../../ui/gen-art.ts';
import { SkillDetail, isActive } from '../SelfColumn.tsx';
import './skill-dialog.css';

const sheet = playText.skillSheet;
export const CAT_CLASS: Record<string, string> = { Buff: 'buff', Offensive: 'off', Defensive: 'def', Debuff: 'debuff', 'Mind-Control': 'mind' };

/** What stands at the right of a row: Passive = on you, no use left today = spent, else ready. */
function stateOf(s: InventoryEntry): { text: string; off: boolean } {
  if (isActive(s)) return { text: sheet.state.ready, off: false };
  return { text: s.usesLeftToday === 0 && /active/i.test(s.triggerType ?? '') ? sheet.state.spent : sheet.state.passive, off: true };
}

/**
 * ISK-201 (mockup P2): the desktop [ใช้สกิล] dialog: a gold ornament frame floating over the action bar, one row per skill
 * (icon, name, kind chip, rank, two lines of the words, state). A press on a ready row opens the detail + [ใช้ <สกิล>] of ISK-177
 * under the list; Passive / spent rows do nothing. Esc, [×] and a press outside close it and give the focus back to `returnTo`.
 */
export function SkillDialog({ open, onClose, returnTo, skills, onUse }: { open: boolean; onClose: () => void; returnTo: RefObject<HTMLElement | null>; skills: readonly InventoryEntry[]; onUse: ((name: string) => void) | null }) {
  const panel = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  const [pick, setPick] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const from = returnTo.current;
    panel.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close.current();
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      setPick(null);
      from?.focus();
    };
  }, [open, returnTo]);

  // ISK-205: the detail + [ใช้] open under the list, below the fold: bring them in and focus the button
  useEffect(() => {
    const use = pick ? panel.current?.querySelector<HTMLElement>('.skill-dlg__body .skill-grid__use') : null;
    use?.focus();
    use?.scrollIntoView?.({ block: 'nearest' });
  }, [pick]);

  if (!open) return null;
  const chosen = skills.find((s) => s.id === pick);
  return createPortal(
    <div className="skill-dlg">
      <div className="skill-dlg__backdrop" onClick={onClose} />
      <div ref={panel} className="skill-dlg__panel" role="dialog" aria-modal="true" aria-label={playText.chat.bar.skillTitle} data-design="skill-dialog" tabIndex={-1}>
        <div className="skill-dlg__head">
          <h2 className="skill-dlg__title">{playText.chat.bar.skillTitle}</h2>
          <button type="button" className="skill-dlg__close" aria-label={uiText.sheet.close} onClick={onClose}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </div>
        <div className="skill-dlg__body">
          {skills.length === 0 ? (
            <p className="skill-dlg__empty">{sheet.empty}</p>
          ) : (
            <ul className="skill-dlg__list">
              {skills.map((s) => {
                const st = stateOf(s);
                const cat = CAT_CLASS[s.category];
                return (
                  <li key={s.id}>
                    <button type="button" className="skill-dlg__row" aria-label={s.name} aria-disabled={st.off} onClick={() => !st.off && setPick(s.id)}>
                      <GameIcon icon={s.icon} label={s.name} size={56} fallback={fallbackIcon(s)} art={skillArt(s.name) ?? undefined} />
                      <span className="skill-dlg__text">
                        <span className="skill-dlg__line">
                          <strong>{s.name}</strong>
                          <span className="skill-dlg__cat" data-cat={cat}>{sheet.category[s.category] ?? s.category}</span>
                          {s.rank && <span className="skill-dlg__rank">{s.rank}</span>}
                        </span>
                        <span className="skill-dlg__desc">{s.description}</span>
                      </span>
                      <span className="skill-dlg__state">{st.text}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          {chosen && <SkillDetail skill={chosen} onUse={onUse} close={onClose} />}
        </div>
      </div>
    </div>,
    document.body,
  );
}
