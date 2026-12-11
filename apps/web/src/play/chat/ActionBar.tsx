import { PLAYER_TEXT_MAX, playerTextLength, type ActionVisibility, type InventoryEntry, type PlaceActionId, type RoomState } from '@isekai/protocol';
import { useEffect, useId, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import attackIcon from '../../assets/icons/action-attack.svg';
import defendIcon from '../../assets/icons/action-defend.svg';
import investigateIcon from '../../assets/icons/action-investigate.svg';
import observeIcon from '../../assets/icons/action-observe.svg';
import persuadeIcon from '../../assets/icons/action-persuade.svg';
import prayIcon from '../../assets/icons/action-pray.svg';
import restIcon from '../../assets/icons/action-rest.svg';
import stealthIcon from '../../assets/icons/action-stealth.svg';
import { lockDetail, lockTitle, secretQuota, sentHow } from '../../screen-models.ts';
import { Button, MaskIcon, playText, uiText } from '../../ui/index.ts';
import { QUICK_WORDS, limitPlayerText, prefillAction, type QuickWord } from './chat-model.ts';
import { SkillDialog } from './SkillDialog.tsx';

const t = playText;
const bar = t.chat.bar;
const VISIBILITY_LABEL = { public: uiText.visibility.public.label, secret: uiText.visibility.secret.label } as const;

/** What the player is composing for this turn. `editing`: changing an action that is already sent. */
export interface ActionDraft {
  text: string;
  visibility: ActionVisibility;
  rest: boolean;
  train: boolean;
  placeAction: PlaceActionId | null;
  editing: boolean;
}
export const EMPTY_DRAFT: ActionDraft = { text: '', visibility: 'public', rest: false, train: false, placeAction: null, editing: false };

const QUICK_ICON: Record<QuickWord, string> = { พูดคุย: persuadeIcon, สังเกต: observeIcon, สืบค้น: investigateIcon, โจมตี: attackIcon, ป้องกัน: defendIcon, สวด: prayIcon, ลอบเร้น: stealthIcon, พัก: restIcon };

/** ISK-199: the 16px line icons of the tools row (UI-P1.html): sparkle, eye, list. */
const TOOL_ICON = {
  skill: 'M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5L18 18M18 6l-2.5 2.5M8.5 15.5L6 18',
  secret: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z',
  kind: 'M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01',
  send: 'M4 12l16-8-6 16-3-7z',
} as const;
function ToolIcon({ name, size = 16 }: { name: keyof typeof TOOL_ICON; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={TOOL_ICON[name]} />
    </svg>
  );
}

/** A warning of the bar as a small one-line chip: the whole text stays in the DOM and in the title. */
function BarChip({ text, tone, children }: { text: string; tone?: 'lock'; children?: React.ReactNode }) {
  return (
    <span className={tone ? `chat-chip chat-chip--${tone}` : 'chat-chip'} title={text}>
      {children ?? text}
    </span>
  );
}

/** ISK-012: "x/200" under a player's text box, and why a long paste got shorter. */
export function TextCount({ text, cut }: { text: string; cut: boolean }) {
  return (
    // data-near: the phone shows the count only when the limit is close (its box is one line high)
    <p className="chat-bar__count" role="status" data-near={cut || playerTextLength(text) >= PLAYER_TEXT_MAX * 0.8 ? '' : undefined}>
      <span>{t.textLimit.count(playerTextLength(text), PLAYER_TEXT_MAX)}</span>
      {/* the box is emptied after a send while `cut` is still set: no notice on an empty box */}
      {cut && text !== '' && <span> {t.textLimit.cut(PLAYER_TEXT_MAX)}</span>}
    </p>
  );
}

/** The AI GM could not finish the turn: why, and [ลองใหม่] when it helps. */
export function GmStatus({ room, onRetry }: { room: RoomState; onRetry: () => void }) {
  if (!room.gmStatus) return null;
  return (
    <div className="play-gm-status">
      <p role="alert">{room.gmStatus.message}</p>
      {room.gmStatus.canRetry && <Button onClick={onRetry}>{t.retry}</Button>}
    </div>
  );
}

/**
 * The warnings of the box as small chips: the lock, the Secret quota, "เปิดเผย…" / the Secret effect, the night, Drowsy.
 * The desktop bar shows them in its tools row; the phone (ISK-202, M1) shows the same chips after the status chips, under the header.
 */
export function ActionChips({ room, seenBy, draft }: { room: RoomState; seenBy: number | null; draft: ActionDraft }) {
  const { you } = room;
  const lock = you.lock;
  const off = Boolean(lock) || (Boolean(you.action) && !draft.editing);
  const visibility: ActionVisibility = draft.visibility === 'secret' && you.secretUsed ? 'public' : draft.visibility;
  const quota = secretQuota(room);
  return (
    <>
      {lock && (
        <span className="chat-chip chat-chip--lock" role="note" aria-label={lockTitle(lock.code)} title={[lockTitle(lock.code), lock.message, lockDetail(room, lock.code)].filter(Boolean).join(' ')}>
          <strong>{lockTitle(lock.code)}</strong> <span>{lock.message}</span> <span>{lockDetail(room, lock.code)}</span>
        </span>
      )}
      {quota.blocked && <BarChip text={quota.blocked} />}
      {!off && (
        <>
          <BarChip text={visibility === 'secret' ? t.action.secretEffect : t.action.publicEffect(seenBy)} />
          {room.phase === 'NOCTHERION' && <BarChip text={t.action.night} />}
        </>
      )}
      {you.drowsy && (
        <span role="note" className="chat-chip" title={t.action.drowsy}>
          {t.action.drowsy}
        </span>
      )}
    </>
  );
}

export interface ActionBarProps {
  room: RoomState;
  /** People + NPCs at your place who would see a public action; null = not known yet. */
  seenBy: number | null;
  draft: ActionDraft;
  setDraft: (next: ActionDraft) => void;
  problem: string | undefined;
  sending: boolean;
  onSend: (draft: ActionDraft) => void;
  onRetry: () => void;
  /** The phone (< 768): the same bar as the desktop one, but no [ใช้สกิล] (the skill row of ISK-178 is there). */
  compact?: boolean;
  /** ISK-177: the skills for [ใช้สกิล] (desktop) and what a press of [ใช้ <สกิล>] does; null = locked. */
  skills?: readonly InventoryEntry[] | undefined;
  onUseSkill?: ((name: string) => void) | null;
}

/**
 * The bottom bar of the chat Play page (GEN-122): eight quick words that only prefill the box, [ลับ], the
 * rounded box and [ส่ง]. Nothing is sent until [ส่ง]. When it cannot be used it says why in words (a lock, a sent
 * action waiting for the turn, the AI GM stuck).
 */
export function ActionBar({ room, seenBy, draft, setDraft, problem, sending, onSend, onRetry, compact, skills, onUseSkill = null }: ActionBarProps) {
  const { you } = room;
  const textId = useId();
  const input = useRef<HTMLTextAreaElement>(null);
  const lock = you.lock;
  const sent = you.action;
  const waiting = Boolean(sent) && !draft.editing && !lock;
  const off = Boolean(lock) || waiting;
  const visibility: ActionVisibility = draft.visibility === 'secret' && you.secretUsed ? 'public' : draft.visibility;
  const [cut, setCut] = useState(false);
  const chips = you.placeActions;
  const [menu, setMenu] = useState(false);
  const [skillOpen, setSkillOpen] = useState(false);
  const menuBtn = useRef<HTMLButtonElement>(null);
  const skillBtn = useRef<HTMLButtonElement>(null);
  const menuBox = useRef<HTMLDivElement>(null);

  // the [ประเภท] menu closes on a press outside it
  useEffect(() => {
    if (!menu) return;
    const away = (e: MouseEvent) => {
      if (!menuBox.current?.contains(e.target as Node)) setMenu(false);
    };
    menuBox.current?.querySelector<HTMLElement>('[role^="menuitem"]:not(:disabled)')?.focus();
    document.addEventListener('mousedown', away);
    return () => document.removeEventListener('mousedown', away);
  }, [menu]);

  function closeMenuOnEscape(event: KeyboardEvent) {
    if (event.key !== 'Escape' || !menu) return;
    event.stopPropagation();
    setMenu(false);
    menuBtn.current?.focus();
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    onSend({ ...draft, visibility });
  }

  // GEN-137 (Q-301 B): every word, พัก too, only fills the box; the server reads REST from the text (GEN-113).
  function quick(word: QuickWord) {
    setDraft({ ...draft, rest: false, train: false, placeAction: null, text: prefillAction(draft.text, word) });
    setMenu(false);
    input.current?.focus();
  }

  function pickChip(id: PlaceActionId, label: string) {
    const on = draft.placeAction !== id;
    setDraft({ ...draft, placeAction: on ? id : null, rest: on && id !== 'train', train: on && id === 'train', text: on && draft.text.trim() === '' ? label : draft.text });
    setMenu(false);
    input.current?.focus();
  }

  // the phone (ISK-202, M1) puts these two as 44px icons in front of the box; the desktop has them in its tools row with their words
  const secretBtn = (
    <button type="button" className="chat-tools__btn chat-tools__btn--secret" aria-label={bar.secretAction} aria-pressed={visibility === 'secret'} disabled={off || you.secretUsed} onClick={() => setDraft({ ...draft, visibility: visibility === 'secret' ? 'public' : 'secret' })}>
      <ToolIcon name="secret" size={compact ? 20 : 16} />
      {!compact && bar.secretAction}
    </button>
  );
  const kindMenu = (
    <div className="chat-tools__menu" ref={menuBox} onKeyDown={closeMenuOnEscape}>
      <button ref={menuBtn} type="button" className="chat-tools__btn" aria-label={bar.kind} aria-haspopup="menu" aria-expanded={menu} disabled={off} onClick={() => setMenu(!menu)}>
        <ToolIcon name="kind" size={compact ? 20 : 16} />
        {!compact && bar.kind}
      </button>
      {menu && (
        <div className="chat-menu" role="menu" aria-label={bar.group}>
          {QUICK_WORDS.map((word) => (
            <button key={word} type="button" role="menuitem" className="chat-menu__item" onClick={() => quick(word)}>
              <MaskIcon src={QUICK_ICON[word]} />
              {bar.actions[word]}
            </button>
          ))}
          {chips === undefined && (
            <button type="button" role="menuitemcheckbox" aria-checked={draft.train} className="chat-menu__item" onClick={() => { setDraft({ ...draft, train: !draft.train, rest: false, placeAction: null }); setMenu(false); }}>
              {t.action.train}
            </button>
          )}
          {chips?.map((chip) => (
            <button key={chip.id} type="button" role="menuitem" className="chat-menu__item" disabled={chip.blocked !== null} title={chip.blocked ?? undefined} onClick={() => pickChip(chip.id, chip.label)}>
              {chip.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );

  return (
    <>
    <form className={visibility === 'secret' && !off ? 'chat-bar chat-bar--secret' : 'chat-bar'} onSubmit={submit} aria-label={t.action.form} data-design="action-bar">
      {/* GmStatus, the sent action (+ [แก้ไข]) and a problem: they sit over the box, so the form stays 140px high */}
      <div className="chat-bar__notes">
        <GmStatus room={room} onRetry={onRetry} />
        {sent && !draft.editing && !lock && (
          <div className="chat-bar__sent">
            <p>{t.action.sent(sentHow(sent, VISIBILITY_LABEL), sent.text)}</p>
            <p className="muted">{room.mode === 'single' ? t.action.waitResult : t.action.waitOthers(t.submitted(room.submittedCount, room.members.filter((m) => m.role === 'player').length))}</p>
            {room.status === 'collecting' && (
              <Button onClick={() => setDraft({ text: sent.text, visibility: sent.visibility, rest: sent.rest, train: Boolean(sent.train), placeAction: null, editing: true })}>{t.action.edit}</Button>
            )}
          </div>
        )}
        {problem && <p role="alert">{problem}</p>}
      </div>
      <div className="chat-compose">
        {compact && (
          <>
            {kindMenu}
            {secretBtn}
          </>
        )}
        <div className="chat-compose__box">
          <label htmlFor={textId} className="sr-only">
            {bar.input}
          </label>
          <textarea
            ref={input}
            id={textId}
            rows={compact ? 1 : 2}
            className="chat-input"
            autoComplete="off"
            value={off ? '' : draft.text}
            disabled={off}
            placeholder={lock ? t.action.closed : waiting ? bar.waiting : compact ? t.chat.phone.placeholder : bar.placeholder}
            onKeyDown={(e) => {
              // [Enter] sends like the one-line box did; [Shift+Enter] is a new line
              if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing || sending) return;
              e.preventDefault();
              e.currentTarget.form?.requestSubmit();
            }}
            onChange={(e) => {
              const next = limitPlayerText(e.target.value);
              setCut(next.cut);
              setDraft({ ...draft, text: next.text });
            }}
          />
          {/* ISK-012 / ISK-199: "x/200" in the corner of the box (still there when the phone keyboard hides the hint) */}
          {!off && <TextCount text={draft.text} cut={cut} />}
        </div>
        <Button className="chat-send" variant="primary" type="submit" aria-label={sent ? bar.resend : bar.sendLabel} disabled={off} loading={sending} loadingText={t.action.sending}>
          <ToolIcon name="send" size={compact ? 20 : 18} />
          {!compact && bar.send}
        </Button>
      </div>
      {/* the phone has the skill row above the form (ISK-178) and its chips under the header (ISK-202) instead */}
      {!compact && (
        <div className="chat-tools">
          <button ref={skillBtn} type="button" className="chat-tools__btn" aria-haspopup="dialog" disabled={off} onClick={() => setSkillOpen(true)}>
            <ToolIcon name="skill" />
            {bar.skill}
          </button>
          {secretBtn}
          {kindMenu}
          {/* ISK-199: what used to be the lines under the form, now small one-line chips (the full text is in the title) */}
          <div className="chat-tools__chips">
            <ActionChips room={room} seenBy={seenBy} draft={draft} />
          </div>
          <span className="chat-tools__edit">{bar.editHint}</span>
        </div>
      )}
    </form>
    {/* outside the form: a portal still bubbles React events, and a press in the dialog must not submit it */}
    {!compact && (
      <SkillDialog open={skillOpen} onClose={() => setSkillOpen(false)} returnTo={skillBtn} skills={skills ?? []} onUse={onUseSkill} />
    )}
    </>
  );
}
