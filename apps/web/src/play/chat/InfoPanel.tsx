import type { RoomEntry, RoomState } from '@isekai/protocol';
import { useState, type ReactNode } from 'react';
import { playText } from '../../ui/index.ts';
import { HereList, PlaceTitle } from '../PlaceColumn.tsx';
import { Whispers, type WhisperText } from '../PrivateColumn.tsx';
import { Companions, Entry, Part, SelfStatus } from '../SelfColumn.tsx';
import type { PlayData } from '../play-api.ts';
import { changeBadges } from './chat-model.ts';
import { PlaceArt } from './PlaceArt.tsx';
import { RovingTabs, panelId, tabId, type TabDef } from './RovingTabs.tsx';

const t = playText.chat.panel;
const PREFIX = 'info';

export const INFO_TABS = ['place', 'self', 'bag', 'people'] as const;
export type InfoTab = (typeof INFO_TABS)[number];
export const TAB_DEFS:readonly TabDef<InfoTab>[] = INFO_TABS.map((id) => ({ id, label: t[id] }));

/** The phone's names: the first tab is "ฉาก" like the bottom bar (GEN-136). */
export const PHONE_TAB_DEFS: readonly TabDef<InfoTab>[] = INFO_TABS.map((id) => ({ id, label: id === 'place' ? t.scene : t[id] }));

/** Everything the four panels read; the same object feeds the desktop side panel and the phone's tabs (GEN-123). */
export interface InfoData {
  room: RoomState;
  data: PlayData;
  entries: readonly RoomEntry[];
  secret: string;
  onTravel: (() => void) | null;
  /** ISK-156: open the map; null / left out = no button. */
  onMap?: (() => void) | null;
  onSave: ((ref: string) => void) | null;
  onRelease: ((ref: string) => void) | null;
  /** Put a skill into the action box. */
  onUse: ((name: string) => void) | null;
  companionProblem: string | undefined;
  whisper: WhisperText;
  whisperProblem: string | undefined;
  onWhisper: (to: string) => void;
  /** GEN-149: open the chat box with an NPC here; null = no chat (an Astral Spirit). */
  onChat?: ((npc: { ref: string; name: string }) => void) | null;
}

function Fold({ title, open, children }: { title: string; open?: boolean; children: ReactNode }) {
  return (
    <details className="info-fold" open={open}>
      <summary>{title}</summary>
      <div className="info-fold__body">{children}</div>
    </details>
  );
}

/** สถานที่: the place (art, name, zone, [เดินทาง]) and who is here. */
export function PlacePanel({ room, data, onTravel, onMap, onSave, onChat }: Pick<InfoData, 'room' | 'data' | 'onTravel' | 'onMap' | 'onSave' | 'onChat'>) {
  const place = room.you.astral ? null : room.you.place;
  return (
    <div className="info-body">
      {place && <PlaceArt place={place} phase={room.phase} weather={room.weather} />}
      <PlaceTitle room={room} onTravel={onTravel} onMap={onMap ?? null} />
      <HereList room={room} data={data} onSave={onSave} onChat={onChat ?? null} />
    </div>
  );
}

/** ตัวฉัน: status, then folds: traits, skills, the log of changed values. */
export function SelfPanel({ data, entries, secret, room, onUse }: Pick<InfoData, 'data' | 'entries' | 'secret' | 'room' | 'onUse'>) {
  const log = entries.filter((e) => e.kind === 'changes' && (e.changes?.length ?? 0) > 0);
  return (
    <div className="info-body">
      <Part label={playText.self.status} value={data.character}>
        {(character) => (
          <>
            <SelfStatus character={character} secret={secret} drowsy={room.you.drowsy} drowsyStatus={room.you.drowsyStatus} />
            <Fold title={t.traits} open>
              {character.strength || character.weakness ? (
                <dl className="info-traits">
                  {([[t.strength, character.strength], [t.weakness, character.weakness]] as const).map(([label, trait]) =>
                    trait && (
                      <div key={label}>
                        <dt>{label}</dt>
                        <dd>
                          <strong>{trait.label}</strong>
                          <p>{trait.description}</p>
                        </dd>
                      </div>
                    ),
                  )}
                </dl>
              ) : (
                <p>{character.personality || playText.loadFailed}</p>
              )}
            </Fold>
          </>
        )}
      </Part>
      <Part label={playText.inventory.label} value={data.inventory}>
        {(inventory) => (
          <Fold title={t.skills(inventory.skills.length)}>
            {inventory.skills.length === 0 ? (
              <p className="muted">{playText.inventory.empty}</p>
            ) : (
              <ul className="play-list">
                {inventory.skills.map((s) => (
                  <Entry key={s.id} entry={s} onUse={onUse} />
                ))}
              </ul>
            )}
          </Fold>
        )}
      </Part>
      <Fold title={t.log}>
        {log.length === 0 ? (
          <p className="muted">{t.logNone}</p>
        ) : (
          <ul className="play-list">
            {log.map((e) => (
              <li key={e.seq}>{`${playText.dayTurnName(e.day, e.phase, e.turn)}: ${changeBadges(e.changes ?? []).map((b) => b.text).join(', ')}`}</li>
            ))}
          </ul>
        )}
      </Fold>
    </div>
  );
}

/** กระเป๋า: coins and the items (and the clues found). */
export function BagPanel({ data, onUse }: Pick<InfoData, 'data' | 'onUse'>) {
  return (
    <div className="info-body">
      <Part label={playText.inventory.label} value={data.inventory}>
        {(inventory) => (
          <>
            <p className="info-coins">
              {playText.self.coins}: {data.character?.coins ?? '…'}
            </p>
            {inventory.items.length === 0 ? (
              <p className="muted">{t.bagEmpty}</p>
            ) : (
              <ul className="play-list">
                {inventory.items.map((i) => (
                  <Entry key={i.id} entry={i} onUse={onUse} />
                ))}
              </ul>
            )}
            {inventory.discoveries.length > 0 && (
              <Fold title={playText.inventory.discoveries(inventory.discoveries.length)}>
                <ul className="play-list play-list--small">
                  {inventory.discoveries.map((d) => (
                    <li key={`${d.kind}:${d.name}`}>
                      {d.name}: {d.text}
                    </li>
                  ))}
                </ul>
              </Fold>
            )}
          </>
        )}
      </Part>
    </div>
  );
}

/** คนรอบตัว: who is here, your companions, and Whisper to an ally. */
export function PeoplePanel({ room, data, entries, onSave, onRelease, companionProblem, whisper, whisperProblem, onWhisper, onChat }: Pick<InfoData, 'room' | 'data' | 'entries' | 'onSave' | 'onRelease' | 'companionProblem' | 'whisper' | 'whisperProblem' | 'onWhisper' | 'onChat'>) {
  const whispers = entries.filter((e) => e.kind === 'whisper');
  return (
    <div className="info-body">
      <h3>{t.around}</h3>
      <HereList room={room} data={data} onSave={onSave} onChat={onChat ?? null} />
      <Part label={playText.companions.label} value={data.companions}>
        {(companions) => <Companions companions={companions} onRelease={onRelease} problem={companionProblem} />}
      </Part>
      <Fold title={playText.private.whisper} open>
        <section aria-label={playText.private.whisper}>
          <Whispers whispers={whispers} allies={room.you.allies} canSend={room.you.role === 'player' && !room.you.astral} problem={whisperProblem} onSend={onWhisper} {...whisper} />
        </section>
      </Fold>
    </div>
  );
}

/** The four tabs and the scrolling panel of the open one; the desktop side panel and the phone's sheet both use it. */
export function InfoTabs({ tab, onPick, children, tabs = TAB_DEFS }: { tab: InfoTab; onPick: (tab: InfoTab) => void; children: ReactNode; tabs?: readonly TabDef<InfoTab>[] }) {
  return (
    <>
      <RovingTabs label={t.label} prefix={PREFIX} tabs={tabs} active={tab} onPick={onPick} />
      <div role="tabpanel" id={panelId(PREFIX, tab)} aria-labelledby={tabId(PREFIX, tab)} className="info-scroll" tabIndex={0}>
        {children}
      </div>
    </>
  );
}

/** The panel of one tab. */
export function InfoTabBody({ tab, ...props }: InfoData & { tab: InfoTab }) {
  return (
    <>
      {tab === 'place' && <PlacePanel {...props} />}
      {tab === 'self' && <SelfPanel {...props} />}
      {tab === 'bag' && <BagPanel {...props} />}
      {tab === 'people' && <PeoplePanel {...props} />}
    </>
  );
}

/** The right panel of the desktop page (340): four tabs and the one that is open. */
export function InfoPanel(props: InfoData & { initial?: InfoTab }) {
  const [tab, setTab] = useState<InfoTab>(props.initial ?? 'place');
  return (
    <aside className="info-panel panel framed"aria-label={t.label}>
      <InfoTabs tab={tab} onPick={setTab}>
        <InfoTabBody tab={tab} {...props} />
      </InfoTabs>
    </aside>
  );
}
