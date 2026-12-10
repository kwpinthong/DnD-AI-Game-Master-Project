import { fallbackIcon, type CharacterView, type StatusView } from '@isekai/protocol';
import { useId, useState, type CSSProperties } from 'react';
import coinIcon from '../../assets/icons/status-coin.svg';
import hpIcon from '../../assets/icons/status-hp.svg';
import staminaIcon from '../../assets/icons/status-stamina.svg';
import { injuryWord, staminaWord } from '../../screen-models.ts';
import { MaskIcon, playText } from '../../ui/index.ts';
import { StatusChip } from '../SelfColumn.tsx';
import { CharacterTag } from './Hud.tsx';
import { ChangeLog, Traits, type InfoData } from './InfoPanel.tsx';

const t = playText.chat.hud;
const c = playText.chat.card;

/** One of your own values: the label, "now/max", the word, and a bar the readers of a screen get as a meter (the numbers are yours, C3). */
function Vital({ icon, label, meterLabel, gauge, word }: { icon: string; label: string; meterLabel: string; gauge: { current: number; max: number }; word: string }) {
  const share = Math.max(0, Math.min(1, gauge.max > 0 ? gauge.current / gauge.max : 0));
  const tone = gauge.current <= 0 ? 'spent' : gauge.current * 4 < gauge.max ? 'low' : 'ok';
  return (
    <div className="vital">
      <span className="vital__label">
        <MaskIcon src={icon} />
        {label}
      </span>
      <span className="vital__num">{`${gauge.current}/${gauge.max}`}</span>
      <span className="vital__word">{word}</span>
      <span className={`meter meter--${tone} vital__bar`} role="meter" aria-label={meterLabel} aria-valuemin={0} aria-valuenow={gauge.current} aria-valuemax={gauge.max}>
        <span className="meter__fill" style={{ '--fill': `${Math.round(share * 100)}%` } as CSSProperties} />
      </span>
    </div>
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
function CharacterDetails({ character, info }: { character: CharacterView; info: InfoData }) {
  const { room, entries, secret } = info;
  const drowsy: StatusView = room.you.drowsyStatus ?? { label: playText.self.drowsy, kind: 'debuff', description: '', icon: fallbackIcon({ status: 'debuff' }) };
  const showDrowsy = room.you.drowsy && !character.statuses.some((s) => s.label === drowsy.label);
  return (
    <div className="char-card__details">
      <dl className="play-stats">
        <Row label={playText.self.title}>{character.socialTitle}</Row>
        <Row label={playText.self.conduct}>{character.conduct}</Row>
        <Row label={playText.self.secret}>{secret}</Row>
      </dl>
      {showDrowsy && (
        <ul className="play-chips" aria-label={c.temporary}>
          <StatusChip status={drowsy} />
        </ul>
      )}
      <h4>{playText.chat.panel.traits}</h4>
      <Traits character={character} />
      <ChangeLog entries={entries} />
    </div>
  );
}

/**
 * The top of the right column (mockup P1, ISK-175): the big avatar, the name, HP and Stamina with a bar each, the coins, the
 * status chips (the list "สถานะ"), and the fold "รายละเอียดตัวละคร" with the rest of what you know about yourself.
 */
export function CharacterCard({ character, info }: { character: CharacterView | null | undefined; info: InfoData }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <section className="panel char-card" aria-label={playText.self.status}>
      <CharacterTag character={character} />
      {character && (
        <>
          <div className="char-card__vitals">
            <Vital icon={hpIcon} label={t.hp} meterLabel={c.hpMeter} gauge={character.hp} word={injuryWord(character.hp)} />
            <Vital icon={staminaIcon} label={t.stamina} meterLabel={c.staminaMeter} gauge={character.stamina} word={staminaWord(character.stamina)} />
            <div className="vital vital--coins">
              <span className="vital__label">
                <MaskIcon src={coinIcon} />
                {t.coinsLabel}
              </span>
              <span className="vital__num">{character.coins}</span>
            </div>
          </div>
          {character.statuses.length > 0 && (
            <ul className="play-chips" aria-label={playText.self.statuses}>
              {character.statuses.map((s) => (
                <StatusChip key={s.label} status={s} />
              ))}
            </ul>
          )}
          <button type="button" className="char-card__fold" aria-expanded={open} aria-controls={id} onClick={() => setOpen((v) => !v)}>
            {c.details}
          </button>
          <div id={id} hidden={!open}>
            {open && <CharacterDetails character={character} info={info} />}
          </div>
        </>
      )}
      {character === null && <p className="muted">{playText.loadFailed}</p>}
    </section>
  );
}
