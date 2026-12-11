import { fallbackIcon, type CharacterView, type RoomState } from '@isekai/protocol';
import type { CSSProperties } from 'react';
import { GameIcon, playText } from '../../ui/index.ts';
import { statusArt } from '../../ui/gen-art.ts';
import { avatarArt } from '../ring-art.ts';

/**
 * The left column of the desktop Play page (mockup P1, ISK-197): one row for each player: a gold-framed face (your own
 * preset picture, else the first letter), the name, a tag on the right ("เจ้า" on yours, online / offline on the others).
 * Only your own row has the HP bar and the status icons: the server does not send anyone else's, so their room stays
 * empty to keep every row the same height. Between 768 and 1365 only the faces show (the names stay for a reader).
 */
export function PartyColumn({ room, character, selfAvatarId }: { room: RoomState; character?: CharacterView | null | undefined; selfAvatarId?: string | null | undefined }) {
  const players = room.members.filter((m) => m.role === 'player');
  return (
    <>
      <h3 className="party__title">{playText.chat.cols.party}</h3>
      <ul className="party__list" aria-label={playText.chat.cols.partyList}>
        {players.map((m) => {
          const own = m.memberId === room.you.memberId;
          const art = own ? avatarArt(selfAvatarId) : null;
          return (
            <li key={m.memberId} className={`party__member${m.online ? '' : ' party__member--off'}`} data-design="party-row">
              <span className="party__av" aria-hidden="true">
                {art ? <img src={art.src} srcSet={art.srcSet} alt="" /> : ([...m.name][0] ?? '?')}
              </span>
              <div className="party__body">
                <div className="party__head">
                  <strong className="party__name">{m.name}</strong>
                  <span className="party__tag">{own ? playText.chat.partyOwner : m.online ? playText.top.online : playText.top.offline}</span>
                </div>
                {own && character ? <OwnVitals character={character} /> : <div className="party__room" aria-hidden="true" />}
              </div>
            </li>
          );
        })}
      </ul>
    </>
  );
}

/** HP "now/max" over a bar (green above half, red from half down), and the status icons under it: your own values only. */
function OwnVitals({ character }: { character: CharacterView }) {
  const { current, max } = character.hp;
  const share = Math.max(0, Math.min(1, max > 0 ? current / max : 0));
  return (
    <div className="party__room">
      <div className="party__hp">
        <span className="party__hp-text">
          <span className="party__hp-label">{playText.chat.hud.hp}</span>
          <span className="party__hp-num">{`${current}/${max}`}</span>
        </span>
        <span className={`party__meter party__meter--${share > 0.5 ? 'ok' : 'low'}`} role="meter" aria-label={playText.chat.card.hpMeter} aria-valuemin={0} aria-valuenow={current} aria-valuemax={max}>
          <span className="party__meter-fill" style={{ '--fill': `${Math.round(share * 100)}%` } as CSSProperties} />
        </span>
      </div>
      <div className="party__status">
        {character.statuses.map((s) => (
          <GameIcon key={s.label} icon={s.icon} label={s.label} size={20} fallback={s.icon?.kind === 'builtin' ? s.icon : fallbackIcon({ status: s.kind })} art={statusArt(s.label) ?? undefined} />
        ))}
      </div>
    </div>
  );
}
