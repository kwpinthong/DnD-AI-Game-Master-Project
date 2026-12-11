import { TURNS_PER_PERIOD, type RoomState } from '@isekai/protocol';
import { playText } from '../../ui/index.ts';
import { avatarArt } from '../ring-art.ts';

/**
 * The bar over the story (mockup P1, ISK-198): "ตา 2/2", a chip for each player (our own in gold, the face of our own
 * character; a friend has the first letter of the name, and green once the server says they sent), and at the right
 * "ส่งแล้ว x/y" in place of the countdown. The server tells how many sent, never who (Q-195), so a friend's chip only
 * turns green when `submitted` is there. A single game has no count.
 */
export function TurnBar({ room, selfAvatarId }: { room: RoomState; selfAvatarId?: string | null | undefined }) {
  const t = playText.chat.turnBar;
  const players = room.members.filter((m) => m.role === 'player');
  return (
    <div className="turn-bar" data-design="turn-bar" aria-live="polite">
      <strong className="turn-bar__turn">{t.turn(room.turn, TURNS_PER_PERIOD)}</strong>
      <ul className="turn-bar__members" aria-label={t.members}>
        {players.map((m) => {
          const own = m.memberId === room.you.memberId;
          const art = own ? avatarArt(selfAvatarId) : null;
          return (
            <li key={m.memberId} className="turn-bar__chip" data-own={own || undefined} data-sent={m.submitted || undefined}>
              <span className="turn-bar__face" aria-hidden="true">
                {art ? <img src={art.src} srcSet={art.srcSet} alt="" /> : ([...m.name][0] ?? '?')}
              </span>
              {m.name}
            </li>
          );
        })}
      </ul>
      {room.mode !== 'single' && <span className="turn-bar__sent num">{playText.submitted(room.submittedCount, players.length)}</span>}
    </div>
  );
}
