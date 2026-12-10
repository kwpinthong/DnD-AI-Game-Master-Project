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
import { BottomSheet, Button, MaskIcon, playText, uiText } from '../../ui/index.ts';
import { SkillSheetBody } from '../SelfColumn.tsx';
import { QUICK_WORDS, limitPlayerText, prefillAction, type QuickWord } from './chat-model.ts';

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

/** GEN-134: the phone row shows the four the mobile mockup shows; the rest go under [อื่นๆ] (eight x 44 do not fit 390). */
const PHONE_ROW: readonly QuickWord[] = ['พูดคุย', 'สังเกต', 'ลอบเร้น', 'พัก'];
const PHONE_REST = QUICK_WORDS.filter((word) => !PHONE_ROW.includes(word));

const QUICK_ICON: Record<QuickWord, string> = { พูดคุย: persuadeIcon, สังเกต: observeIcon, สืบค้น: investigateIcon, โจมตี: attackIcon, ป้องกัน: defendIcon, สวด: prayIcon, ลอบเร้น: stealthIcon, พัก: restIcon };

/** ISK-012: "x/200" under a player's text box, and why a long paste got shorter. */
export function TextCount({ text, cut }: { text: string; cut: boolean }) {
  return (
    <p className="chat-bar__count" role="status">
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
  /** The phone (GEN-123): icon buttons and [อื่นๆ] instead of the row of words. */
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
  const [more, setMore] = useState(false);
  const textId = useId();
  const input = useRef<HTMLInputElement>(null);
  const moreBtn = useRef<HTMLButtonElement>(null);
  const quota = secretQuota(room);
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
    setMore(false);
    setMenu(false);
    input.current?.focus();
  }

  /** Escape on [อื่นๆ] or inside its list closes the list and puts focus back on [อื่นๆ]. */
  function closeOnEscape(event: KeyboardEvent) {
    if (event.key !== 'Escape' || !more) return;
    setMore(false);
    moreBtn.current?.focus();
  }

  function pickChip(id: PlaceActionId, label: string) {
    const on = draft.placeAction !== id;
    setDraft({ ...draft, placeAction: on ? id : null, rest: on && id !== 'train', train: on && id === 'train', text: on && draft.text.trim() === '' ? label : draft.text });
    setMore(false);
    setMenu(false);
    input.current?.focus();
  }

  /** One of the eight words; `iconOnly` (the phone's row) leaves the word to the aria-label. */
  function wordButton(word: QuickWord, iconOnly: boolean) {
    return (
      <button
        key={word}
        type="button"
        className={iconOnly ? 'chat-quick__btn chat-quick__btn--icon' : 'chat-quick__btn'}
        disabled={off}
        aria-label={iconOnly ? bar.actions[word] : undefined}
        onClick={() => quick(word)}
      >
        <MaskIcon src={QUICK_ICON[word]} />
        {!iconOnly && bar.actions[word]}
      </button>
    );
  }

  // The server does not send the place's chips yet (GEN-069 pending): TRAIN stays reachable without them.
  const extraButtons = (
    <>
      {chips === undefined && (
        <button type="button" className="chat-quick__btn" disabled={off} aria-pressed={draft.train} onClick={() => setDraft({ ...draft, train: !draft.train, rest: false, placeAction: null })}>
          {t.action.train}
        </button>
      )}
      {chips?.map((chip) => (
        <button key={chip.id} type="button" className="chat-quick__btn" disabled={off || chip.blocked !== null} title={chip.blocked ?? undefined} aria-pressed={draft.placeAction === chip.id} onClick={() => pickChip(chip.id, chip.label)}>
          {chip.label}
        </button>
      ))}
    </>
  );

  return (
    <>
    <form className={visibility === 'secret' && !off ? 'chat-bar chat-bar--secret' : 'chat-bar'} onSubmit={submit} aria-label={t.action.form}>
      <GmStatus room={room} onRetry={onRetry} />
      {lock && (
        <div className="play-lock" role="note" aria-label={lockTitle(lock.code)}>
          <strong>{lockTitle(lock.code)}</strong>
          <p>{lock.message}</p>
          {lockDetail(room, lock.code) && <p className="muted">{lockDetail(room, lock.code)}</p>}
        </div>
      )}
      {sent && !draft.editing && !lock && (
        <div className="chat-bar__sent">
          <p>{t.action.sent(sentHow(sent, VISIBILITY_LABEL), sent.text)}</p>
          <p className="muted">{room.mode === 'single' ? t.action.waitResult : t.action.waitOthers(t.submitted(room.submittedCount, room.members.filter((m) => m.role === 'player').length))}</p>
          {room.status === 'collecting' && (
            <Button onClick={() => setDraft({ text: sent.text, visibility: sent.visibility, rest: sent.rest, train: Boolean(sent.train), placeAction: null, editing: true })}>{t.action.edit}</Button>
          )}
        </div>
      )}
      {compact ? (
        <>
          {/* Phone: four words as 44 x 44 icons (the word is the aria-label) and [อื่นๆ], which lists the rest with words. */}
          <div className="chat-quick chat-quick--icons" role="group" aria-label={bar.group}>
            {PHONE_ROW.map((word) => wordButton(word, true))}
            <button ref={moreBtn} type="button" className="chat-quick__more" aria-expanded={more} onClick={() => setMore(!more)} onKeyDown={closeOnEscape}>
              {bar.more}
            </button>
          </div>
          {more && (
            <div className="chat-quick chat-quick--list" role="group" aria-label={bar.moreGroup} onKeyDown={closeOnEscape}>
              {PHONE_REST.map((word) => wordButton(word, false))}
              {extraButtons}
            </div>
          )}
        </>
      ) : null}
      <div className="chat-compose">
        {compact && (
          <label className="chat-secret">
            <input type="checkbox" checked={visibility === 'secret'} disabled={off || you.secretUsed} onChange={(e) => setDraft({ ...draft, visibility: e.target.checked ? 'secret' : 'public' })} />
            {bar.secret}
          </label>
        )}
        <label htmlFor={textId} className="sr-only">
          {bar.input}
        </label>
        <input
          ref={input}
          id={textId}
          type="text"
          className="chat-input"
          autoComplete="off"
          value={off ? '' : draft.text}
          disabled={off}
          placeholder={lock ? t.action.closed : waiting ? bar.waiting : bar.placeholder}
          onChange={(e) => {
            const next = limitPlayerText(e.target.value);
            setCut(next.cut);
            setDraft({ ...draft, text: next.text });
          }}
        />
        {compact && (
          <Button className="chat-send" variant="primary" type="submit" aria-label={sent ? bar.resend : bar.sendLabel} disabled={off} loading={sending} loadingText={t.action.sending}>
            {bar.send}
          </Button>
        )}
      </div>
      {/* ISK-012: its own line under the box (not in the row with [ส่ง], and still there when the phone keyboard hides the hint). */}
      {!off && <TextCount text={draft.text} cut={cut} />}
      {!compact && (
        <div className="chat-tools">
          <div className="chat-tools__menu" ref={menuBox} onKeyDown={closeMenuOnEscape}>
            <button ref={menuBtn} type="button" className="chat-tools__btn" aria-haspopup="menu" aria-expanded={menu} disabled={off} onClick={() => setMenu(!menu)}>
              {bar.kind}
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
          <button ref={skillBtn} type="button" className="chat-tools__btn" aria-haspopup="dialog" disabled={off} onClick={() => setSkillOpen(true)}>
            {bar.skill}
          </button>
          <button type="button" className="chat-tools__btn chat-tools__btn--secret" aria-label={bar.secretAction} aria-pressed={visibility === 'secret'} disabled={off || you.secretUsed} onClick={() => setDraft({ ...draft, visibility: visibility === 'secret' ? 'public' : 'secret' })}>
            {bar.secretAction}
          </button>
          <Button className="chat-send" variant="primary" type="submit" aria-label={sent ? bar.resend : bar.sendLabel} disabled={off} loading={sending} loadingText={t.action.sending}>
            {bar.send}
          </Button>
        </div>
      )}
      {!off && (
        <p className="chat-bar__hint">
          {quota.blocked && <span className="play-action__quota">{quota.blocked} </span>}
          <span>{visibility === 'secret' ? t.action.secretEffect : t.action.publicEffect(seenBy)}</span>
          {room.phase === 'NOCTHERION' && <span> {t.action.night}</span>}
        </p>
      )}
      {off && quota.blocked && <p className="chat-bar__hint">{quota.blocked}</p>}
      {you.drowsy && (
        <p className="chat-bar__hint" role="note">
          {t.action.drowsy}
        </p>
      )}
      {problem && <p role="alert">{problem}</p>}
    </form>
    {/* outside the form: a portal still bubbles React events, and a press in the dialog must not submit it */}
    {!compact && (
      <BottomSheet open={skillOpen} onClose={() => setSkillOpen(false)} label={bar.skillTitle} returnTo={skillBtn}>
        <SkillSheetBody skills={skills ?? []} onUse={onUseSkill} close={() => setSkillOpen(false)} />
      </BottomSheet>
    )}
    </>
  );
}
