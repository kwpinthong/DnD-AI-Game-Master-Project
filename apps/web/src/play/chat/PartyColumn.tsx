import type { RoomState } from '@isekai/protocol';
import { playText } from '../../ui/index.ts';
import { Avatar } from './Bubbles.tsx';

/** The left column of the desktop Play page (mockup P1): who plays in this room. Between 768 and 1365 only the faces show (the names stay for a reader). */
export function PartyColumn({ room }: { room: RoomState }) {
  const players = room.members.filter((m) => m.role === 'player');
  return (
    <>
      <h3 className="party__title">{playText.chat.cols.party}</h3>
      <ul className="party__list" aria-label={playText.chat.cols.partyList}>
        {players.map((m) => (
          <li key={m.memberId} className="party__member">
            <Avatar name={m.name} own={m.memberId === room.you.memberId} />
            <span className="party__name">{m.name}</span>
            <span className="party__state">{m.online ? playText.top.online : playText.top.offline}</span>
          </li>
        ))}
      </ul>
    </>
  );
}
