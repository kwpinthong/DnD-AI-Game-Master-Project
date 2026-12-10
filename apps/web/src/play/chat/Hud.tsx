import { PHASES, weatherText, type CharacterView, type RoomState } from '@isekai/protocol';
import type { ReactNode } from 'react';
import coinIcon from '../../assets/icons/status-coin.svg';
import hpIcon from '../../assets/icons/status-hp.svg';
import staminaIcon from '../../assets/icons/status-stamina.svg';
import { injuryWord, staminaWord, topBar } from '../../screen-models.ts';
import { Button, MaskIcon, playText } from '../../ui/index.ts';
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

/** The top of the right column: who you are and your values (they left the top bar in ISK-174). */
export function CharacterCard({ character }: { character: CharacterView | null | undefined }) {
  return (
    <div className="panel char-card">
      <CharacterTag character={character} />
      <StatusHud character={character} />
    </div>
  );
}

/**
 * The phone's top bar (GEN-123), two lines: the place + a small dial with the period / [เมนู], then HP, Stamina, coins +
 * "ส่งแล้ว x/y". Same dial, same labels as the desktop bar; History lives in the menu here.
 */
export function CompactHudBar({ room, character, menuOpen, onMenu }: { room: RoomState; character: CharacterView | null | undefined; menuOpen: boolean; onMenu: () => void }) {
  const bar = topBar(room);
  const place = room.you.astral ? playText.lock.astral_spirit : (room.you.place?.name ?? playText.place.nowhere);
  return (
    <div className="hud hud--compact">
      <div className="hud-line">
        <h3 className="display hud-place">{place}</h3>
        <div className="hud-time" role="group" aria-label={playText.top.label}>
          <PeriodDial room={room} />
          <span className="hud-time__now">
            {bar.day} · {PERIOD_WORD[room.phase]} · {playText.top.turn(room.turn)}
          </span>
        </div>
        <Button aria-expanded={menuOpen} onClick={onMenu}>
          {playText.top.menu}
        </Button>
      </div>
      <div className="hud-line">
        {character !== null && <StatusHud character={character} />}
        {bar.submitted && <span className="hud-sent">{bar.submitted}</span>}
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
