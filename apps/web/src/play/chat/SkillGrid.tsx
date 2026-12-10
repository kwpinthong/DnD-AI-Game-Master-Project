import { fallbackIcon, type InventoryView } from '@isekai/protocol';
import { useId } from 'react';
import { GameIcon, Skeleton, playText } from '../../ui/index.ts';
import { skillArt } from '../../ui/gen-art.ts';
import { isActive } from '../SelfColumn.tsx';

const c = playText.chat.card;
const inv = playText.inventory;

/**
 * The skill card of mockup P1 (ISK-175): an icon for each skill with its name under it, three to four in a row. A press
 * puts "ใช้ <สกิล>: " into the action box (`onUse`, the same as the [ใช้] of the old list); with no `onUse` (locked), or for a
 * Passive skill / one with no use left today, the button is disabled. The rank, kind and uses left are in its title.
 */
export function SkillGrid({ inventory, onUse }: { inventory: InventoryView | null | undefined; onUse: ((name: string) => void) | null }) {
  const title = useId();
  return (
    <section className="panel skill-card" aria-labelledby={title}>
      <h3 id={title}>{c.skills}</h3>
      {inventory === undefined ? (
        <Skeleton lines={2} />
      ) : inventory === null ? (
        <p className="muted">{playText.loadFailed}</p>
      ) : inventory.skills.length === 0 ? (
        <p className="muted">{playText.skillSheet.empty}</p>
      ) : (
        <div role="group" aria-label={c.skills}>
          <ul className="skill-grid skill-grid--card">
            {inventory.skills.map((s) => {
              const meta = [s.rank ? inv.rank(s.rank) : null, s.triggerType, s.usesLeftToday != null ? inv.usesLeft(s.usesLeftToday) : null].filter(Boolean).join(' · ');
              return (
                <li key={s.id}>
                  <button type="button" className="skill-grid__btn" aria-label={s.name} title={[meta, s.description].filter(Boolean).join(' — ')} disabled={!onUse || !isActive(s)} onClick={() => onUse?.(s.name)}>
                    <GameIcon icon={s.icon} label={s.name} size={48} fallback={fallbackIcon(s)} art={skillArt(s.name) ?? undefined} />
                    <span className="skill-grid__name">{s.name}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </section>
  );
}
