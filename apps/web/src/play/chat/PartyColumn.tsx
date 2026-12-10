import type { RoomState } from '@isekai/protocol';
import { topBar } from '../../screen-models.ts';
import { playText } from '../../ui/index.ts';
import { Avatar } from './Bubbles.tsx';

/**
 * The left column of the desktop Play page (mockup P1, ISK-175): a card for each player, the face (your own preset avatar,
 * else the first letter), the name, "คุณ" on yours, and a dot online / offline; under the list "ส่งแล้ว x/y" (a count only,
 * never who: Q-195, so no row says sent or not). Between 768 and 1365 only the faces show (the names stay for a reader).
 */
export function PartyColumn({ room, selfAvatarId }: { room: RoomState; selfAvatarId?: string | null | undefined }) {
  const players = room.members.filter((m) => m.role === 'player');
  const sent = topBar(room).submitted;
  return (
    <>
      <h3 className="party__title">{playText.chat.cols.party}</h3>
      <ul className="party__list" aria-label={playText.chat.cols.partyList}>
        {players.map((m) => {
          const own = m.memberId === room.you.memberId;
          const state = m.online ? playText.top.online : playText.top.offline;
          return (
            <li key={m.memberId} className="party__member">
              <Avatar name={m.name} own={own} avatarId={own ? selfAvatarId : undefined} />
              <span className="party__name">{m.name}</span>
              {own && <span className="party__you">{playText.chat.card.own}</span>}
              <span className={`party__dot party__dot--${m.online ? 'on' : 'off'}`} role="img" aria-label={state} />
            </li>
          );
        })}
      </ul>
      {sent && <p className="party__sent">{sent}</p>}
    </>
  );
}
