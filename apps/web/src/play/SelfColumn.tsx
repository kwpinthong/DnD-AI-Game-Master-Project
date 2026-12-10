import { fallbackIcon, type CharacterView, type CompanionView, type InventoryEntry, type InventoryView, type StatusView } from '@isekai/protocol';
import { useRef, useState, type ReactNode } from 'react';
import { bondBar, injuryWord, staminaWord } from '../screen-models.ts';
import { Banner, BottomSheet, Button, EmptyState, GameIcon, Meter, Panel, Skeleton, StepBar, playText } from '../ui/index.ts';
import { skillArt, statusArt } from '../ui/gen-art.ts';
import { useCompact } from './chat/useCompact.ts';
import type { PlayData } from './play-api.ts';

const t = playText;

function Stat({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="play-stat">
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

function Gauge({ label, gauge, word }: { label: string; gauge: { current: number; max: number }; word: string }) {
  const tone = gauge.current <= 0 ? 'spent' : gauge.current * 4 < gauge.max ? 'low' : 'ok';
  return (
    <Stat label={label}>
      <span className="play-stat__value">
        {gauge.current}/{gauge.max}
      </span>
      <span className="play-stat__word">{word}</span>
      <Meter label={t.self.gauge(label, gauge.current, gauge.max)} value={gauge.current} max={gauge.max} tone={tone} />
    </Stat>
  );
}

/** ISK-124: a status chip, icon + words; the colour follows the kind, the dashed edge marks a debuff. Tap / focus shows why (never a number). */
export function StatusChip({ status }: { status: StatusView }) {
  const [open, setOpen] = useState(false);
  const compact = useCompact();
  const btn = useRef<HTMLButtonElement>(null);
  const icon = (size: number) => <GameIcon icon={status.icon} label={status.label} size={size} fallback={fallbackIcon({ status: status.kind })} art={statusArt(status.label) ?? undefined} />;
  return (
    <li className={`chip chip--${status.kind}`} title={status.description || undefined}>
      {/* ISK-143: on a phone the tap opens the detail sheet (M2); focus must not open it, the sheet takes focus itself. */}
      <button ref={btn} type="button" className="chip__btn" aria-label={status.label} aria-expanded={open} onFocus={compact ? undefined : () => setOpen(true)} onBlur={compact ? undefined : () => setOpen(false)} onClick={() => setOpen(true)}>
        {icon(16)}
        {status.label}
      </button>
      {open && !compact && status.description && <span className="chip__desc">{status.description}</span>}
      <BottomSheet open={open && compact} onClose={() => setOpen(false)} label={status.label} returnTo={btn}>
        <div className="status-sheet">
          {icon(64)}
          <span className={`chip chip--${status.kind}`}>{t.skillSheet.statusKind[status.kind] ?? status.kind}</span>
          {status.description && <p>{status.description}</p>}
        </div>
      </BottomSheet>
    </li>
  );
}

/**
 * 4.3 your own status. Own HP / Stamina / coins are numbers with a word; Reputation is the title only and Karma
 * one of the 11 words (C3: the numbers never reach the web). `secret`: the quota line of `secretQuota`.
 */
export function SelfStatus({ character, secret, drowsy, drowsyStatus = null }: { character: CharacterView; secret: string; drowsy: boolean; drowsyStatus?: StatusView | null }) {
  // ISK-119: the socket's drowsy flag shows the chip at once (its row text from `drowsyStatus`), and never twice when
  // the character already lists it.
  const own = character.statuses;
  const drowsyChip: StatusView = drowsyStatus ?? { label: t.self.drowsy, kind: 'debuff', description: '', icon: fallbackIcon({ status: 'debuff' }) };
  const statuses = drowsy && !own.some((s) => s.label === t.self.drowsy) ? [...own, drowsyChip] : own;
  return (
    <>
      <header className="play-status__who">
        <h3 className="display play-status__name">{character.name}</h3>
        <small>{t.self.realName}</small>
      </header>
      <p className="play-status__look">{character.appearance}</p>
      <dl className="play-stats">
        <Gauge label={t.self.hp} gauge={character.hp} word={injuryWord(character.hp)} />
        <Gauge label={t.self.stamina} gauge={character.stamina} word={staminaWord(character.stamina)} />
        <Stat label={t.self.coins}>{character.coins}</Stat>
        <Stat label={t.self.title}>
          <span className="play-status__title">{character.socialTitle}</span>
        </Stat>
        <Stat label={t.self.conduct}>{character.conduct}</Stat>
        <Stat label={t.self.secret}>{secret}</Stat>
      </dl>
      {statuses.length > 0 && (
        <ul className="play-chips" aria-label={t.self.statuses}>
          {statuses.map((s) => (
            <StatusChip key={s.label} status={s} />
          ))}
        </ul>
      )}
    </>
  );
}

/** One panel of the column. The section stays the same element while its data loads, fails or reloads. */
export function Part<T>({ label, value, children }: { label: string; value: T | null | undefined; children: (value: T) => ReactNode }) {
  return (
    <Panel title={label} variant="framed" className="play-panel">
      {value === undefined ? <Skeleton lines={3} /> : value === null ? <p className="muted">{t.loadFailed}</p> : children(value)}
    </Panel>
  );
}

const MAX_COMPANIONS = 3;

/** 4.3 companions: the alias or the name, "หลัก" for the main one, the bond as a word + 6 steps (F4, no number). */
export function Companions({ companions, onRelease, problem }: { companions: CompanionView[]; onRelease: ((ref: string) => void) | null; problem: string | undefined }) {
  return (
    <>
      <Banner level={3}>{t.companions.count(companions.length)}</Banner>
      {problem && <p role="alert">{problem}</p>}
      {companions.length === 0 ? (
        <p className="muted">{t.companions.empty}</p>
      ) : (
        <ul className="play-list">
          {companions.map((c) => (
            <li key={c.ref} className="play-companion">
              <span className="play-companion__name">{c.name}</span>
              {c.role === 'main' && <span className="chip">{t.companions.main}</span>}
              {onRelease && (
                <Button className="play-companion__release" aria-label={t.companions.releaseName(c.name)} onClick={() => onRelease(c.ref)}>
                  {t.companions.release}
                </Button>
              )}
              {c.bond && (
                <span className="play-companion__bond">
                  <StepBar label={t.companions.bond(c.bond.word)} cells={bondBar(c.bond)} />
                  <span>{c.bond.word}</span>
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
      {companions.length > 0 && companions.length < MAX_COMPANIONS && <p className="muted play-panel__foot">{t.companions.free(MAX_COMPANIONS - companions.length)}</p>}
    </>
  );
}

export const isActive = (e: InventoryEntry) => /active/i.test(e.triggerType ?? '') && e.usesLeftToday !== 0;

export function Entry({ entry, onUse }: { entry: InventoryEntry; onUse: ((name: string) => void) | null }) {
  return (
    <li className="play-skill" title={entry.description}>
      <GameIcon icon={entry.icon} label={entry.name} size={20} fallback={fallbackIcon(entry)} art={skillArt(entry.name) ?? undefined} />
      <span className="play-skill__name">{entry.name}</span>
      <span className="play-skill__meta">
        {[entry.rank ? t.inventory.rank(entry.rank) : null, entry.triggerType, entry.usesLeftToday != null ? t.inventory.usesLeft(entry.usesLeftToday) : null]
          .filter((s): s is string => Boolean(s))
          .join(' · ')}
      </span>
      {onUse && isActive(entry) && (
        <Button className="play-skill__use" aria-label={t.inventory.useName(entry.name)} onClick={() => onUse(entry.name)}>
          {t.inventory.use}
        </Button>
      )}
    </li>
  );
}

/** What one skill sheet says: rank / kind / uses left, the words, and [ใช้ <สกิล>] (only for an Active skill with a use left, and only when not locked). */
export function SkillDetail({ skill, onUse, close }: { skill: InventoryEntry; onUse: ((name: string) => void) | null; close: () => void }) {
  return (
    <div className="skill-grid__detail">
      <p className="skill-grid__meta">{[skill.rank ? t.inventory.rank(skill.rank) : null, skill.triggerType, skill.usesLeftToday != null ? t.inventory.usesLeft(skill.usesLeftToday) : null].filter(Boolean).join(' · ')}</p>
      <p>{skill.description}</p>
      {onUse && isActive(skill) && (
        <Button variant="primary" className="skill-grid__use" aria-label={t.inventory.useName(skill.name)} onClick={() => { onUse(skill.name); close(); }}>
          {t.inventory.use}
        </Button>
      )}
    </div>
  );
}

/** ISK-143 (P2): the skill sheet's body: a grid of icons with the name under each; a tap shows the text, [ใช้] puts the name in the action box. */
export function SkillSheetBody({ skills, onUse, close }: { skills: readonly InventoryEntry[]; onUse: ((name: string) => void) | null; close: () => void }) {
  const [pick, setPick] = useState<string | null>(null);
  if (skills.length === 0) return <EmptyState title={t.skillSheet.empty} />;
  const chosen = skills.find((s) => s.id === pick);
  return (
    <>
      <ul className="skill-grid">
        {skills.map((s) => (
          <li key={s.id}>
            <button type="button" className="skill-grid__btn" aria-label={s.name} aria-pressed={pick === s.id} onClick={() => setPick(s.id)}>
              <GameIcon icon={s.icon} label={s.name} size={48} fallback={fallbackIcon(s)} art={skillArt(s.name) ?? undefined} />
              <span className="skill-grid__name">{s.name}</span>
            </button>
          </li>
        ))}
      </ul>
      {chosen ? (
        <SkillDetail skill={chosen} onUse={onUse} close={close} />
      ) : (
        <p className="muted">{t.skillSheet.hint}</p>
      )}
    </>
  );
}

/** 4.3 skills + items: name, Rank, Active "วันนี้เหลือ n" / Passive; [ใช้] puts the skill into the action box. */
function Skills({ inventory, onUse }: { inventory: InventoryView; onUse: ((name: string) => void) | null }) {
  const entries = [...inventory.skills, ...inventory.items];
  return (
    <>
      <Banner level={3}>{t.inventory.heading}</Banner>
      {entries.length === 0 ? (
        <p className="muted">{t.inventory.empty}</p>
      ) : (
        <ul className="play-list">
          {entries.map((e) => (
            <Entry key={e.id} entry={e} onUse={onUse} />
          ))}
        </ul>
      )}
      {inventory.discoveries.length > 0 && (
        <>
          <h4>{t.inventory.discoveries(inventory.discoveries.length)}</h4>
          <ul className="play-list play-list--small">
            {inventory.discoveries.map((d) => (
              <li key={`${d.kind}:${d.name}`}>
                {d.name}: {d.text}
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  );
}

/** The left column (272): status / companions / skills + items. */
export function SelfColumn({
  data,
  secret,
  drowsy,
  onUse,
  onRelease,
  companionProblem,
}: {
  data: PlayData;
  secret: string;
  drowsy: boolean;
  onUse: ((name: string) => void) | null;
  onRelease: ((ref: string) => void) | null;
  companionProblem: string | undefined;
}) {
  return (
    <aside className="play-self" aria-label={t.self.column}>
      <Part label={t.self.status} value={data.character}>
        {(character) => <SelfStatus character={character} secret={secret} drowsy={drowsy} />}
      </Part>
      <Part label={t.companions.label} value={data.companions}>
        {(companions) => <Companions companions={companions} onRelease={onRelease} problem={companionProblem} />}
      </Part>
      <Part label={t.inventory.label} value={data.inventory}>
        {(inventory) => <Skills inventory={inventory} onUse={onUse} />}
      </Part>
    </aside>
  );
}
