import { PHASES, TURNS_PER_PERIOD, fallbackIcon, weatherText, type CharacterView, type RoomState, type StatusView } from '@isekai/protocol';
import { useRef, useState, type ReactNode, type RefObject } from 'react';
import coinIcon from '../../assets/icons/status-coin.svg';
import hpIcon from '../../assets/icons/status-hp.svg';
import staminaIcon from '../../assets/icons/status-stamina.svg';
import { injuryWord, staminaWord, topBar } from '../../screen-models.ts';
import { BottomSheet, Button, MaskIcon, playText } from '../../ui/index.ts';
import { avatarArt } from '../ring-art.ts';
import { Avatar } from './Bubbles.tsx';
import { CharacterDetails } from './CharacterCard.tsx';
import type { InfoData } from './InfoPanel.tsx';
import { PhoneStatusChip } from './PhoneSheets.tsx';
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

/**
 * The phone's top bar (mockup M1, ISK-202): your face and name as one button ("รายละเอียดตัวละคร": the rest of what you know
 * about yourself, the coins too), HP and ST in words (no bars), the date chip with the weather as an icon, and [☰] at the
 * far right. Your status chips and the warnings are the row under it (`CompactStatusRow`); the tabs are in the menu.
 */
export function CompactHudBar({
  room,
  character,
  menuOpen,
  onMenu,
  menuRef,
  info,
}: {
  room: RoomState;
  character: CharacterView | null | undefined;
  menuOpen: boolean;
  onMenu: () => void;
  menuRef?: RefObject<HTMLButtonElement | null>;
  info: InfoData;
}) {
  const bar = topBar(room);
  const [open, setOpen] = useState(false);
  const who = useRef<HTMLButtonElement>(null);
  const art = avatarArt(character?.avatarId);
  const m = playText.chat.phone;
  const face = (
    <span className="hud-m1__av" aria-hidden="true">
      {art ? <img src={art.src} srcSet={art.srcSet} alt="" /> : ([...(character?.name ?? '?')][0] ?? '?')}
    </span>
  );
  return (
    <div className="hud hud--m1">
      {character ? (
        <button ref={who} type="button" className="hud-m1__who" aria-label={playText.chat.card.details} aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(true)}>
          {face}
          <span className="hud-m1__id">
            <strong className="hud-m1__name">{character.name}</strong>
            <span className="hud-m1__vitals num">
              <span className="hud-m1__hp">{`${t.hp} ${character.hp.current}/${character.hp.max}`}</span>
              <span className="hud-m1__st">{`${m.staminaShort} ${character.stamina.current}/${character.stamina.max}`}</span>
            </span>
          </span>
        </button>
      ) : (
        <div className="hud-m1__who">
          {face}
          <span className="hud-m1__id">
            <strong className="hud-m1__name">{t.loading}</strong>
          </span>
        </div>
      )}
      <span className="hud-m1__date">
        <WeatherIcon weather={room.weather} label={room.weather ? weatherText(room.weather) : bar.weather} />
        {playText.top.chipShort(room.day, PERIOD_WORD[room.phase])}
      </span>
      <button ref={menuRef} type="button" className="btn btn--secondary hud-burger" aria-label={playText.top.menu} aria-haspopup="dialog" aria-expanded={menuOpen} data-menu-trigger="" onClick={onMenu}>
        {BURGER}
      </button>
      {character && (
        <BottomSheet open={open} onClose={() => setOpen(false)} label={playText.chat.card.details} returnTo={who}>
          <CharacterDetails character={character} info={info} coins />
        </BottomSheet>
      )}
    </div>
  );
}

/**
 * The row under the phone's header (mockup M1, ISK-202): your status chips (a tap opens the why, M2), the warnings of the
 * box as chips after them (`warnings`, one line: the row slides sideways when they are many), and at the right "ตา 2/2 · ส่งแล้ว 2/4".
 */
export function CompactStatusRow({ room, character, warnings }: { room: RoomState; character: CharacterView | null | undefined; warnings?: ReactNode }) {
  const drowsy: StatusView = room.you.drowsyStatus ?? { label: playText.self.drowsy, kind: 'debuff', description: '', icon: fallbackIcon({ status: 'debuff' }) };
  const statuses = character ? (room.you.drowsy && !character.statuses.some((s) => s.label === drowsy.label) ? [...character.statuses, drowsy] : character.statuses) : [];
  const turn = playText.chat.turnBar.turn(room.turn, TURNS_PER_PERIOD);
  const players = room.members.filter((m) => m.role === 'player').length;
  return (
    <div className="hud-m1__row" role="group" aria-label={playText.chat.phone.chips}>
      <div className="hud-m1__scroll">
        {statuses.length > 0 && (
          <ul className="hud-m1__chips" aria-label={playText.self.statuses}>
            {statuses.map((s) => (
              <PhoneStatusChip key={s.label} status={s} />
            ))}
          </ul>
        )}
        {warnings}
      </div>
      <span className="hud-m1__turn num">{room.mode === 'single' ? turn : playText.chat.phone.turnAndSent(turn, playText.submitted(room.submittedCount, players))}</span>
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
