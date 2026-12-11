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

const ICON = { width: 14, height: 14, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;
const BOOK = (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2z M4 21V5" />
  </svg>
);

/** The weather as a small icon in the date chip (ISK-196); the night is the moon of mockup P1. Its word is the aria-label. */
function WeatherIcon({ weather, label }: { weather: RoomState['weather']; label: string }) {
  const kind = weather?.weather;
  const path =
    kind === 'Clear Night' || kind === 'Dark Night' ? (
      <path d="M20 14A8 8 0 1 1 10 4a6 6 0 0 0 10 10z" />
    ) : kind === 'Rain' ? (
      <path d="M7 15a4 4 0 0 1 .5-8A5.5 5.5 0 0 1 18 8.5a3.3 3.3 0 0 1-.5 6.5z M8 18l-1 3 M12 18l-1 3 M16 18l-1 3" />
    ) : kind === 'Storm' ? (
      <path d="M7 14a4 4 0 0 1 .5-7A5.5 5.5 0 0 1 18 7.5a3.3 3.3 0 0 1-.5 6.5z M12 14l-2 4h3l-2 4" />
    ) : kind === 'Fog' ? (
      <path d="M4 8h16M3 12h18M6 16h14M9 20h8" />
    ) : kind === 'Clear' ? (
      <path d="M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5L19 19M19 5l-1.5 1.5M6.5 17.5L5 19" />
    ) : (
      <path d="M7 17a4 4 0 0 1 .5-8A5.5 5.5 0 0 1 18 10.5a3.3 3.3 0 0 1-.5 6.5z" />
    );
  return (
    <svg {...ICON} role="img" aria-label={label}>
      {path}
    </svg>
  );
}

/**
 * The top bar of mockup P1 (ISK-196, desktop only; the phone has `CompactHudBar`): the brand and the game's name on the
 * left, the date chip (weather as an icon in it) and [☰] on the right. The count of who sent lives with the party.
 */
export function HudBar({ room, gameName, menuOpen, onMenu }: { room: RoomState; gameName?: string | undefined; menuOpen: boolean; onMenu: () => void }) {
  const bar = topBar(room);
  return (
    <div className="hud hud--p1" role="group" aria-label={playText.top.label}>
      <div className="hud-brand display">
        {BOOK}
        <span>{playText.top.brand}</span>
      </div>
      <h3 className="display hud-game">{gameName ?? playText.room}</h3>
      <div className="hud-me">
        <span className="hud-chip">
          <WeatherIcon weather={room.weather} label={room.weather ? weatherText(room.weather) : bar.weather} />
          <span>{playText.top.chip(room.day, PERIOD_WORD[room.phase], room.turn)}</span>
        </span>
        <Button className="hud-burger" aria-label={playText.top.menu} aria-expanded={menuOpen} data-menu-trigger="" onClick={onMenu}>
          {BURGER}
        </Button>
      </div>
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
