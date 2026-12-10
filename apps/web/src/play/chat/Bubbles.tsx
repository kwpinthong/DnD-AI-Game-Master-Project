import type { NpcLineView, RollView } from '@isekai/protocol';
import { useState, type ReactNode } from 'react';
import { playText } from '../../ui/strings.ts';
import { avatarArt, RING_ART, ringFor } from '../ring-art.ts';
import type { BadgeTone } from './chat-model.ts';
import { splitBubbles } from './stream.ts';

/**
 * The pieces of one chat feed (GEN-122), all props and no state, so the phone layout (GEN-123) puts them in
 * its own frame. Who speaks is told by the side, the box and a word, never by colour alone.
 */

/** ISK-176: what a bubble holds under its text: the vote buttons get to know whether the bubble is hovered, focused or tapped. */
export type Under = ReactNode | ((active: boolean) => ReactNode);

/**
 * One bubble of the feed: its side (`data-side`) and whether the pointer / focus / a tap is on it, so the small vote
 * icons under it show only then (they stay once a vote is made). Keyboard: focus-within shows them too.
 */
function Bubble({ side, className, children }: { side: 'left' | 'right'; className: string; children: (active: boolean) => ReactNode }) {
  const [active, setActive] = useState(false);
  return (
    <div
      className={className}
      data-side={side}
      onMouseEnter={() => setActive(true)}
      onMouseLeave={() => setActive(false)}
      onFocus={() => setActive(true)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setActive(false);
      }}
      onClick={() => setActive(true)}
    >
      {children(active)}
    </div>
  );
}

export type Grade = NonNullable<NpcLineView['grade']>;

/**
 * A round avatar with the painted ring of its kind (GEN-132): the NPC's grade when the payload gave it, our own character =
 * player, anyone else (another player, a grade we are not told) = the neutral B ring. Inside: the preset picture of
 * `avatarId` (ISK-007), or the first letter when there is none (a character made before ISK-006) or it does not load.
 */
export function Avatar({ name, grade, size = 'md', own = false, slot, avatarId, alt }: { name: string; grade?: Grade | undefined; size?: 'md' | 'lg'; own?: boolean; slot?: number | undefined; avatarId?: string | null | undefined; /** ISK-138: read out (a list of faces); left out = decoration. */ alt?: string | undefined }) {
  const ring = ringFor({ own, grade });
  const [broken, setBroken] = useState<string>();
  const art = broken === avatarId ? null : avatarArt(avatarId);
  return (
    <span className={`chat-avatar chat-avatar--${size} chat-avatar--${grade ? `g-${grade.toLowerCase()}` : 'plain'}${slot ? ` chat-avatar--npc-${slot}` : ''}`} data-ring={ring} {...(alt && art ? {} : { 'aria-hidden': true })}>
      {art ? <img className="chat-avatar__face" src={art.src} srcSet={art.srcSet} alt={alt ?? ''}onError={() => setBroken(avatarId ?? undefined)} /> : ([...name][0] ?? '?')}
      <img className="chat-avatar__ring" src={RING_ART[ring]} alt="" />
    </span>
  );
}

/** Our own action: amber box on the right with "คุณ" above; "ลับ" is a word badge, not only a colour. */
export function OwnBubble({ text, secret = false, self }: { text: string; secret?: boolean; /** ISK-007: our avatar beside the box (left out = none). */ self?: { name: string; avatarId: string | null } | undefined }) {
  return (
    <div className="chat-row chat-row--own" data-side="right">
      <div className="chat-col chat-col--own">
        <span className="chat-who">
          {playText.chat.you}
          {secret && <span className="chat-badge chat-badge--secret">{playText.chat.secret}</span>}
        </span>
        <p className="chat-box chat-box--own">{text}</p>
      </div>
      {self && <Avatar name={self.name} avatarId={self.avatarId} own />}
    </div>
  );
}

/**
 * What an NPC says: avatar + name + short boxes (GEN-148), on the left. `slot` = its colour (--npc-N) in this feed,
 * amber without one. `lines` = what is out so far while it streams. `children` = the vote buttons.
 */
export function NpcBubble({
  name,
  grade,
  text,
  slot,
  lines = splitBubbles(text),
  privateLine = false,
  children,
}: {
  name: string;
  grade?: Grade | undefined;
  text: string;
  slot?: number | undefined;
  lines?: readonly string[];
  privateLine?: boolean;
  children?: Under;
}) {
  return (
    <Bubble side="left" className="chat-row chat-row--left">
      {(active) => (
        <>
      <Avatar name={name} grade={grade} slot={slot} />
      <div className="chat-col">
        <span className={`chat-who chat-who--npc${slot ? ` chat-npc-${slot}` : ''}`}>
          {name}
          {privateLine && <span className="chat-badge chat-badge--private">{playText.chat.privateLine}</span>}
        </span>
        {lines.map((line, i) => (
          <p key={i} className="chat-box chat-box--npc">
            {line}
          </p>
        ))}
        {typeof children === 'function' ? children(active) : children}
      </div>
        </>
      )}
    </Bubble>
  );
}

/** "กำลังพิมพ์…": at the NPC's avatar once its line is here, or a plain one while the dialogue stage may still write. */
export function TypingBubble({ name, grade, slot }: { name?: string | undefined; grade?: Grade | undefined; slot?: number | undefined }) {
  const label = name ? `${name} ${playText.chat.typing}` : playText.chat.typing;
  return (
    <div className="chat-row chat-row--left" data-side="left" role="status" aria-label={label}>
      <Avatar name={name ?? '…'} grade={grade} slot={slot} />
      <div className="chat-col">
        {name && <span className={`chat-who chat-who--npc${slot ? ` chat-npc-${slot}` : ''}`}>{name}</span>}
        <p className="chat-box chat-box--npc chat-typing">
          {playText.chat.typing}
          <span className="chat-typing__dots" aria-hidden="true">
            <span className="chat-typing__dot" />
            <span className="chat-typing__dot" />
            <span className="chat-typing__dot" />
          </span>
        </p>
      </div>
    </div>
  );
}

/** What another player did: avatar + their alias (never the name, GEN-117) + box, on the left. */
export function PlayerBubble({ alias, text, avatarId }: { alias: string; text: string; avatarId?: string | null | undefined }) {
  return (
    <div className="chat-row chat-row--left" data-side="left">
      <Avatar name={alias} avatarId={avatarId} />
      <div className="chat-col">
        <span className="chat-who chat-who--player">{alias}</span>
        <p className="chat-box chat-box--player">{text}</p>
      </div>
    </div>
  );
}

/** GM narration and NPC reactions (ISK-176): the word "ผู้บรรยาย" above, italic text, no box, on the left. */
export function NarrationLine({ text, tag, note, children }: { text: string; tag?: string | undefined; /** Under the text, before the votes (the fallback label). */ note?: ReactNode; children?: Under }) {
  return (
    <Bubble side="left" className="chat-narration">
      {(active) => (
        <>
          <span className="chat-tag chat-tag--narrator">{playText.chat.narrator}</span>
          {tag && <span className="chat-tag">{tag}</span>}
          <p className="chat-narration__text">{text}</p>
          {note}
          {typeof children === 'function' ? children(active) : children}
        </>
      )}
    </Bubble>
  );
}

/** A small capsule in the centre: a roll, a changed value. */
export function ResultBadge({ tone = 'plain', children }: { tone?: BadgeTone | 'hit'; children: ReactNode }) {
  return <span className={`chat-result chat-result--${tone}`}>{children}</span>;
}

/**
 * The roll of our own action as a small card (mockup P1): a d20, the face, the difficulty word and the outcome as a
 * word (not only a colour); why in a fold (words only). `RollView` has no DC, so no target is drawn.
 */
export function RollBadge({ roll }: { roll: RollView }) {
  return (
    <div className="chat-center">
      <div className="chat-roll" data-outcome={roll.outcome}>
        <svg className="chat-roll__die" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M12 2l9 5v10l-9 5-9-5V7z M12 2v20 M3 7l9 5 9-5" />
        </svg>
        <span className="chat-roll__face">{`${playText.chat.roll} ${roll.d20}`}</span>
        <span className="chat-roll__hard">{roll.difficulty}</span>
        <span className="chat-roll__out">{playText.outcome[roll.outcome]}</span>
      </div>
      {roll.factors.length > 0 && (
        <details className="chat-why">
          <summary>{playText.private.why}</summary>
          <ul aria-label={playText.private.factors}>
            {roll.factors.map((f, i) => (
              <li key={i}>{`${playText.private.dir[f.dir]} ${f.label}`}</li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

/** "— บ่าย · เทิร์น 1 · น้ำพุกลางเมือง —" */
export function FeedDivider({ text }: { text: string }) {
  return <div className="chat-divider">{text}</div>;
}
