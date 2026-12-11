import { fallbackIcon, type CharacterView, type StatusView } from '@isekai/protocol';
import { useRef, useState, type CSSProperties } from 'react';
import { BottomSheet, GameIcon, Skeleton, playText } from '../../ui/index.ts';
import { statusArt } from '../../ui/gen-art.ts';
import { avatarArt } from '../ring-art.ts';
import { ChangeLog, Traits, type InfoData } from './InfoPanel.tsx';

const t = playText.chat.hud;
const c = playText.chat.card;

/** HP / Stamina of mockup P1: the label, "now/max" and a bar of the colour in `tone`; the readers of a screen get it as a meter. */
function Vital({ label, meterLabel, gauge, tone }: { label: string; meterLabel: string; gauge: { current: number; max: number }; tone: 'hp' | 'stamina' }) {
  const share = Math.max(0, Math.min(1, gauge.max > 0 ? gauge.current / gauge.max : 0));
  return (
    <div className="vital">
      <div className="vital__head">
        <span className="vital__label">{label}</span>
        <span className="vital__num">{`${gauge.current}/${gauge.max}`}</span>
      </div>
      <span className={`vital__bar vital__bar--${tone}`} role="meter" aria-label={meterLabel} aria-valuemin={0} aria-valuenow={gauge.current} aria-valuemax={gauge.max}>
        <span className="vital__fill" style={{ '--fill': `${Math.round(share * 100)}%` } as CSSProperties} />
      </span>
    </div>
  );
}

/** A status of the list "สถานะ" (P1): its icon, the name in bold and the words of what it does (the server sends no time left). */
function StatusRow({ status }: { status: StatusView }) {
  return (
    <li className="status-row">
      <GameIcon icon={status.icon} label={status.label} size={40} fallback={status.icon?.kind === 'builtin' ? status.icon : fallbackIcon({ status: status.kind })} art={statusArt(status.label) ?? undefined} />
      <div>
        <strong>{status.label}</strong>
        {status.description && <div className="status-row__desc">{status.description}</div>}
      </div>
    </li>
  );
}

function Row({ label, children }: { label: string; children: string }) {
  return (
    <div className="play-stat">
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

/** What the old "ตัวฉัน" tab held besides the values: the Secret quota line, Drowsy, the title and conduct, strength / weakness, the log. (The companions stay in "คนรอบตัว", where [ปล่อย] and Whisper are: never twice on a screen.) */
export function CharacterDetails({ character, info, coins = false }: { character: CharacterView; info: InfoData; /** ISK-202: the phone's header has no coins, so they are here */ coins?: boolean }) {
  const { entries, secret } = info;
  return (
    <div className="char-card__details">
      <p className="hud-who__seen">
        {t.seenAs} {character.appearance}
      </p>
      <dl className="play-stats">
        {coins && <Row label={t.coinsLabel}>{String(character.coins)}</Row>}
        <Row label={playText.self.title}>{character.socialTitle}</Row>
        <Row label={playText.self.conduct}>{character.conduct}</Row>
        <Row label={playText.self.secret}>{secret}</Row>
      </dl>
      <h4>{playText.chat.panel.traits}</h4>
      <Traits character={character} />
      <ChangeLog entries={entries} />
    </div>
  );
}

/**
 * The top of the right column (mockup P1, ISK-200): the face and the name (one button that opens "รายละเอียดตัวละคร", the
 * rest of what you know about yourself), the karma as a word, HP and Stamina with a bar each, the coins as a small line,
 * then the list "สถานะ": icon, name and what it does. The numbers of the karma never reach the web.
 */
export function CharacterCard({ character, info }: { character: CharacterView | null | undefined; info: InfoData }) {
  const [open, setOpen] = useState(false);
  const btn = useRef<HTMLButtonElement>(null);
  const art = avatarArt(character?.avatarId);
  const { room } = info;
  // ISK-119: the socket's drowsy flag shows the status at once, and never twice when the character already lists it
  const drowsy: StatusView = room.you.drowsyStatus ?? { label: playText.self.drowsy, kind: 'debuff', description: '', icon: fallbackIcon({ status: 'debuff' }) };
  const statuses = character ? (room.you.drowsy && !character.statuses.some((s) => s.label === drowsy.label) ? [...character.statuses, drowsy] : character.statuses) : [];
  return (
    <section className="panel char-card" aria-label={playText.self.status} data-design="self-top">
      {character && (
        <>
          <button ref={btn} type="button" className="char-card__who" aria-label={c.details} aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(true)}>
            <span className="char-card__av" aria-hidden="true">
              {art ? <img src={art.src} srcSet={art.srcSet} alt="" /> : ([...character.name][0] ?? '?')}
            </span>
            <span className="char-card__id">
              <span className="char-card__name display">{character.name}</span>
              <span className="char-card__karma">
                {c.karma} · <span>{character.conduct}</span>
              </span>
            </span>
          </button>
          <div className="char-card__vitals">
            <Vital label={t.hp} meterLabel={c.hpMeter} gauge={character.hp} tone="hp" />
            <Vital label={c.staminaLabel} meterLabel={c.staminaMeter} gauge={character.stamina} tone="stamina" />
            <div className="char-card__coins">
              <span>{t.coinsLabel}</span> <span className="num">{character.coins}</span>
            </div>
          </div>
          {statuses.length > 0 && (
            <div className="char-card__status" data-design="self-status">
              <h3 className="char-card__h">{c.statusHead}</h3>
              <ul aria-label={playText.self.statuses}>
                {statuses.map((s) => (
                  <StatusRow key={s.label} status={s} />
                ))}
              </ul>
            </div>
          )}
          <BottomSheet open={open} onClose={() => setOpen(false)} label={c.details} returnTo={btn}>
            <CharacterDetails character={character} info={info} />
          </BottomSheet>
        </>
      )}
      {character === undefined && <Skeleton lines={3} />}
      {character === null && <p className="muted">{playText.loadFailed}</p>}
    </section>
  );
}
