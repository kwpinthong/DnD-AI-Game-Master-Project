import { PHASES, fallbackIcon, weatherText, type CharacterView, type RoomState, type StatusView } from '@isekai/protocol';
import type { CSSProperties, ReactNode, RefObject } from 'react';
import coinIcon from '../../assets/icons/status-coin.svg';
import hpIcon from '../../assets/icons/status-hp.svg';
import staminaIcon from '../../assets/icons/status-stamina.svg';
import { injuryWord, staminaWord, topBar } from '../../screen-models.ts';
import { Button, MaskIcon, playText } from '../../ui/index.ts';
import { StatusChip } from '../SelfColumn.tsx';
import { Avatar } from './Bubbles.tsx';
import { PERIOD_WORD, dialAngle, dialLabel } from './chat-model.ts';

const t = playText.chat.hud;

/** Avatar + the character's name + how the others see them (the alias); `character` undefined while it loads. */
export function CharacterTag({ character }: { character: (Pick<CharacterView, 'name' | 'appearance'> & { avatarId?: string | null }) | null | undefined }) {
  return (
    <div className="hud-who" role="group" aria-label={t.label}>
      <Avatar name={character?.name ?? '?'} size="lg" own avatarId={character?.avatarId} />
      <div>
        <div className="hud-who__name display">{character?.name ?? t.loading}</div>
        <div className="hud-who__seen">
          {t.seenAs} {character?.appearance ?? t.loading}
        </div>
      </div>
    </div>
  );
}

function Stat({ icon, label, children }: { icon: string; label: string; children: ReactNode }) {
  return (
    <span className="hud-stat">
      <MaskIcon src={icon} />
      <span className="hud-stat__label">{label}</span>
      <span className="hud-stat__value">{children}</span>
    </span>
  );
}

/** HP (number + word), Stamina (word), coins, each with its icon AND its label. */
export function StatusHud({ character }: { character: Pick<CharacterView, 'hp' | 'stamina' | 'coins'> | null | undefined }) {
  if (!character) {
    return (
      <div className="hud-stats">
        <span className="muted">{t.loading}</span>
      </div>
    );
  }
  return (
    <div className="hud-stats">
      <Stat icon={hpIcon} label={t.hp}>
        {character.hp.current}
        <span className="hud-stat__max">/{character.hp.max}</span> <span className="hud-stat__word">{injuryWord(character.hp)}</span>
      </Stat>
      <Stat icon={staminaIcon} label={t.stamina}>
        {staminaWord(character.stamina)}
      </Stat>
      <Stat icon={coinIcon} label={t.coinsLabel}>
        {character.coins}
      </Stat>
    </div>
  );
}

const SLOT_PATH = [
  // a half circle cut into 4 slots of 45 degrees: centre (60,60), radius 50, from the left
  'M10 60 A50 50 0 0 1 24.6 24.6',
  'M24.6 24.6 A50 50 0 0 1 60 10',
  'M60 10 A50 50 0 0 1 95.4 24.6',
  'M95.4 24.6 A50 50 0 0 1 110 60',
] as const;

/** The day as a half-circle dial of 4 periods with a hand on the current one; the words are in `aria-label`. */
export function PeriodDial({ room }: { room: Pick<RoomState, 'day' | 'phase' | 'turn' | 'weather'> }) {
  const now = PHASES.indexOf(room.phase);
  return (
    <svg className="hud-dial" viewBox="0 0 120 66" role="img" aria-label={dialLabel(room)}>
      {SLOT_PATH.map((d, i) => (
        <path key={d} d={d} className={i === now ? 'hud-dial__slot hud-dial__slot--now' : i < now ? 'hud-dial__slot hud-dial__slot--done' : 'hud-dial__slot'} />
      ))}
      <line className="hud-dial__hand" x1="60" y1="60" x2="60" y2="20" transform={`rotate(${dialAngle(room.phase)} 60 60)`} />
      <circle className="hud-dial__pin" cx="60" cy="60" r="4" />
    </svg>
  );
}

/** The ☰ of mockup P1: three lines, drawn here so the bar has no picture file to load. */
const BURGER = (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M4 7h16M4 12h16M4 17h16" />
  </svg>
);

/**
 * The thin top bar of mockup P1 (ISK-174): the game's name on the left, the day / period / turn pill in the middle, [☰]
 * on the right. Your values live in the character card; History is in the menu.
 */
export function HudBar({ room, gameName, menuOpen, onMenu }: { room: RoomState; gameName?: string | undefined; menuOpen: boolean; onMenu: () => void }) {
  const bar = topBar(room);
  return (
    <div className="hud hud--p1" role="group" aria-label={playText.top.label}>
      <h3 className="display hud-game">{gameName ?? playText.room}</h3>
      <div className="hud-time hud-time--pill">
        <span className="hud-pill">{`${bar.day} · ${PERIOD_WORD[room.phase]} · ${playText.top.turn(room.turn)}`}</span>
        <span className="hud-time__weather">
          <span className="sr-only">{playText.top.weather} </span>
          {room.weather ? weatherText(room.weather) : bar.weather}
        </span>
        {bar.submitted && <span className="hud-sent">{bar.submitted}</span>}
      </div>
      <Button className="hud-burger" aria-label={playText.top.menu} aria-expanded={menuOpen} data-menu-trigger="" onClick={onMenu}>
        {BURGER}
      </Button>
    </div>
  );
}

/** A small bar for one of your own values in the phone's header: "label now/max" over a thin bar; the screen reader gets a meter. */
function MiniMeter({ label, shown, meterLabel, gauge }: { label: string; shown: string; meterLabel: string; gauge: { current: number; max: number } }) {
  const share = Math.max(0, Math.min(1, gauge.max > 0 ? gauge.current / gauge.max : 0));
  const tone = gauge.current <= 0 ? 'spent' : gauge.current * 4 < gauge.max ? 'low' : 'ok';
  return (
    <span className="hud-mini">
      <span className="hud-mini__text" aria-hidden="true">
        {label} {shown}
      </span>
      <span className={`meter meter--${tone}`} role="meter" aria-label={meterLabel} aria-valuemin={0} aria-valuenow={gauge.current} aria-valuemax={gauge.max}>
        <span className="meter__fill" style={{ '--fill': `${Math.round(share * 100)}%` } as CSSProperties} />
      </span>
    </span>
  );
}

/**
 * The phone's top bar (mockup M1, ISK-178): your face, your name and a small HP / Stamina bar each, [☰]; under it your
 * status chips (a tap opens the why, M2) and the day / period / turn pill. No dial: the numbers live with the character.
 * The tabs and "ส่งแล้ว x/y" are in the menu.
 */
export function CompactHudBar({
  room,
  character,
  menuOpen,
  onMenu,
  menuRef,
}: {
  room: RoomState;
  character: CharacterView | null | undefined;
  menuOpen: boolean;
  onMenu: () => void;
  menuRef?: RefObject<HTMLButtonElement | null>;
}) {
  const bar = topBar(room);
  const card = playText.chat.card;
  const drowsy: StatusView = room.you.drowsyStatus ?? { label: playText.self.drowsy, kind: 'debuff', description: '', icon: fallbackIcon({ status: 'debuff' }) };
  const statuses = character ? (room.you.drowsy && !character.statuses.some((s) => s.label === drowsy.label) ? [...character.statuses, drowsy] : character.statuses) : [];
  return (
    <div className="hud hud--m1">
      <div className="hud-m1__top">
        <div className="hud-m1__who" role="group" aria-label={t.label}>
          <Avatar name={character?.name ?? '?'} own avatarId={character?.avatarId} />
          <div className="hud-m1__id">
            <div className="hud-m1__name display">{character?.name ?? t.loading}</div>
            {character && (
              <div className="hud-m1__vitals">
                <MiniMeter label={t.hp} shown={`${character.hp.current}/${character.hp.max}`} meterLabel={card.hpMeter} gauge={character.hp} />
                <MiniMeter label={t.stamina} shown={`${character.stamina.current}/${character.stamina.max}`} meterLabel={card.staminaMeter} gauge={character.stamina} />
              </div>
            )}
          </div>
        </div>
        <button ref={menuRef} type="button" className="btn btn--secondary hud-burger" aria-label={playText.top.menu} aria-haspopup="dialog" aria-expanded={menuOpen} data-menu-trigger="" onClick={onMenu}>
          {BURGER}
        </button>
      </div>
      <div className="hud-m1__row">
        {statuses.length > 0 && (
          <ul className="play-chips hud-m1__chips" aria-label={playText.self.statuses}>
            {statuses.map((s) => (
              <StatusChip key={s.label} status={s} />
            ))}
          </ul>
        )}
        <span className="hud-pill hud-m1__time" role="group" aria-label={playText.top.label}>{`${bar.day} · ${PERIOD_WORD[room.phase]} · ${playText.top.turn(room.turn)}`}</span>
      </div>
    </div>
  );
}

/** The dial, the day, the turn, the weather and "ส่งแล้ว x/y" (the count only, Q-195). */
export function TimeHud({ room, children }: { room: RoomState; children?: ReactNode }) {
  const bar = topBar(room);
  return (
    <div className="hud-time" role="group" aria-label={playText.top.label}>
      <PeriodDial room={room} />
      <div className="hud-time__text">
        <span className="hud-time__day">{bar.day}</span>
        <span className="hud-time__now">
          {PERIOD_WORD[room.phase]} · {playText.top.turn(room.turn)}
        </span>
        <span className="hud-time__weather">
          <span className="sr-only">{playText.top.weather} </span>
          {room.weather ? weatherText(room.weather) : bar.weather}
        </span>
      </div>
      {bar.submitted && <span className="hud-sent">{bar.submitted}</span>}
      {children}
    </div>
  );
}
