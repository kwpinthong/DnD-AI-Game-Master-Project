import { VOTE_REASON_LABEL, VoteReason, type EntryVote } from '@isekai/protocol';
import { voteText } from './strings.ts';

export interface VoteButtonsProps {
  /** The player's current vote (`RoomEntry.myVote`); null = none. */
  value: EntryVote | null;
  /** The vote to store: the pressed one, the other one when changing, or null when the pressed one is pressed again. */
  onVote: (next: EntryVote | null) => void;
  /** A request is running. */
  disabled?: boolean;
  /** The group's name for a screen reader (default: the AI message one). */
  label?: string;
  /** GEN-168: the 👎 reasons picked so far; with `onReasons`, the chips show while the vote is 👎. */
  reasons?: readonly VoteReason[];
  onReasons?: (next: VoteReason[]) => void;
  /**
   * ISK-176: small icon-only buttons plus "สำนวนแปลก" (= 👎 with the reason `translation`); `shown` says whether the
   * set is drawn now (hover / focus / tap of its bubble, or a vote already made). Without it the set is the plain one.
   */
  compact?: { shown: boolean };
}

/**
 * ถูกใจ / ไม่ถูกใจ under a message the AI GM wrote (GEN-107). Render it only for a player and only when the
 * entry has `myVote` (the server leaves it out for the Human GM and for text that is not the AI's).
 */
export function VoteButtons({ value, onVote, disabled = false, label = voteText.group, reasons = [], onReasons, compact }: VoteButtonsProps) {
  const reasonChips = () => (
    <div className="vote-reasons" role="group" aria-label={voteText.reasons}>
      {VoteReason.options.map((r) => {
        const on = reasons.includes(r);
        return (
          <button key={r} type="button" className="vote-reason" aria-pressed={on} onClick={() => onReasons?.(on ? reasons.filter((x) => x !== r) : [...reasons, r])}>
            {VOTE_REASON_LABEL[r]}
          </button>
        );
      })}
    </div>
  );
  if (compact) {
    const odd = value === 'down' && reasons.includes('translation');
    const small = (cls: string, name: string, icon: string, pressed: boolean, onClick: () => void) => (
      <button type="button" className={`vote-btn vote-btn--${cls}`} aria-label={name} aria-pressed={pressed} disabled={disabled} onClick={onClick}>
        <span aria-hidden="true">{icon}</span>
      </button>
    );
    return (
      <div className="vote-buttons" role="group" aria-label={label} data-shown={compact.shown ? 'true' : 'false'}>
        {small('up', voteText.up.label, voteText.up.icon, value === 'up', () => onVote(value === 'up' ? null : 'up'))}
        {small('down', voteText.down.label, voteText.down.icon, value === 'down', () => onVote(value === 'down' ? null : 'down'))}
        {onReasons && small('odd', voteText.odd.label, voteText.odd.icon, odd, () => onReasons(odd ? reasons.filter((x) => x !== 'translation') : [...reasons, 'translation']))}
        {value === 'down' && onReasons && reasonChips()}
      </div>
    );
  }
  const button = (vote: EntryVote) => (
    <button
      type="button"
      className={`vote-btn vote-btn--${vote}`}
      aria-pressed={value === vote}
      disabled={disabled}
      onClick={() => onVote(value === vote ? null : vote)}
    >
      <span aria-hidden="true">{voteText[vote].icon}</span> {voteText[vote].label}
    </button>
  );
  return (
    <div className="vote-buttons" role="group" aria-label={label}>
      {button('up')}
      {button('down')}
      {value === 'down' && onReasons && reasonChips()}
    </div>
  );
}
