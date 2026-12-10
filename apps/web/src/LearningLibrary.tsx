import { LearningType, type LearningEntryView, type LearningLibraryResponse } from '@isekai/protocol';
import { useCallback, useEffect, useState } from 'react';
import { deleteLearningEntry, deleteLearningGame, fetchLearningLibrary, type AdminResult } from './admin-api.ts';
import { Button } from './ui/Button.tsx';
import { ConfirmDialog } from './ui/ConfirmDialog.tsx';
import { EmptyState, ErrorState, Panel, Skeleton } from './ui/parts.tsx';
import { libraryText as t } from './ui/strings.ts';
import './library.css';

/**
 * The Learning library (GEN-091, Screens and Flows v2 §7): what the AI GM keeps across games, by source game, in
 * the 5 types of GEN-084. Only the server owner sees or deletes it (Q-168): it lives behind the admin code and a
 * 403 hands the session back. A voted example whose votes no longer pass shows as suspended (GEN-081).
 */

type State = { state: 'loading' } | { state: 'error' } | { state: 'ready'; data: LearningLibraryResponse };
type Confirm = { kind: 'entry'; id: string } | { kind: 'game'; id: string; name: string };

const TYPES = LearningType.options;

const day = (ms: number) => new Date(ms).toLocaleDateString('th-TH', { day: 'numeric', month: 'short' });

/** The type's own facts. Numbers are fine here: this is the owner's page, not a player's. */
function detailLine(e: LearningEntryView): string {
  switch (e.type) {
    case 'lore':
      return t.endingPath[e.detail.endingPath];
    case 'feedback_note':
      return t.fromComments(e.detail.fromComments);
    case 'good_example':
    case 'avoid': {
      const d = e.detail;
      const parts = [t.kind[d.kind], d.dcLabel, d.d20 === null ? null : `d20 ${d.d20}`, d.result === null ? null : t.result[d.result], t.votes(d.up, d.down, d.players)];
      return parts.filter((part) => part !== null).join(' · ');
    }
    case 'style':
      return `${t.topVerbs}: ${e.detail.topVerbs.join(', ')} · ${t.secretShare(e.detail.secretShare)}`;
  }
}

/** A1 icon button: the word 'ลบ' lives in the aria-label only. */
export function TrashButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <Button variant="danger" className="lib-entry__delete" aria-label={label} onClick={onClick}>
      <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14M10 10v6M14 10v6" />
      </svg>
    </Button>
  );
}

function Entry({ entry: e, onDelete }: { entry: LearningEntryView; onDelete: () => void }) {
  return (
    <li className={e.status === 'suspended' ? 'lib-entry lib-entry--suspended' : 'lib-entry'}>
      <p className="lib-entry__meta">
        <span className="lib-entry__type">{t.type[e.type]}</span>
        <span>{day(e.createdAt)}</span>
        {e.status === 'suspended' && <span className="lib-entry__suspended">{t.suspended}</span>}
      </p>
      <p className="lib-entry__content">{e.content}</p>
      <p className="lib-entry__detail">{detailLine(e)}</p>
      {e.tags.length > 0 && (
        <ul className="lib-entry__tags" aria-label="tag">
          {e.tags.map((tag) => (
            <li key={tag}>{tag}</li>
          ))}
        </ul>
      )}
      {e.status === 'suspended' && <p className="lib-entry__note">{t.suspendedNote}</p>}
      <TrashButton label={`${t.remove} ${e.content}`} onClick={onDelete} />
    </li>
  );
}

export function LearningLibrary({ apiBaseUrl, token, onForbidden }: { apiBaseUrl: string; token: string; onForbidden: (message: string) => void }) {
  const [view, setView] = useState<State>({ state: 'loading' });
  const [type, setType] = useState<LearningType | 'all'>('all');
  const [game, setGame] = useState('');
  const [confirm, setConfirm] = useState<Confirm | null>(null);
  const [busy, setBusy] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  /** Takes an answer: the library on success, back to the admin code on a 403; false = it failed. */
  const take = useCallback(
    (result: AdminResult<LearningLibraryResponse>): boolean => {
      if (result.kind === 'forbidden') onForbidden(result.message);
      if (result.kind === 'ok') setView({ state: 'ready', data: result.data });
      return result.kind === 'ok';
    },
    [onForbidden],
  );

  const load = useCallback(async () => {
    setView({ state: 'loading' });
    const result = await fetchLearningLibrary(apiBaseUrl, token);
    if (!take(result) && result.kind === 'error') setView({ state: 'error' });
  }, [apiBaseUrl, token, take]);
  useEffect(() => {
    void load();
  }, [load]);

  async function remove(target: Confirm) {
    setBusy(true);
    setDeleteError(null);
    const result = target.kind === 'entry' ? await deleteLearningEntry(apiBaseUrl, token, target.id) : await deleteLearningGame(apiBaseUrl, token, target.id);
    setBusy(false);
    if (take(result) || result.kind === 'forbidden') setConfirm(null);
    else setDeleteError(result.kind === 'error' ? result.message : t.deleteFailed);
  }

  if (view.state === 'loading') return <Skeleton lines={4} />;
  if (view.state === 'error') return <ErrorState message={t.loadFailed} onRetry={() => void load()} />;

  const { entries, counts } = view.data;
  if (entries.length === 0) return <EmptyState title={t.emptyTitle}>{t.emptyText}</EmptyState>;

  const games = [...new Map(entries.map((e) => [e.sourceGameId, { id: e.sourceGameId, name: e.sourceGameName, score: e.sourceScore }])).values()];
  const shown = entries.filter((e) => (type === 'all' || e.type === type) && (game === '' || e.sourceGameId === game));
  const total = TYPES.reduce((sum, k) => sum + counts[k], 0);

  return (
    <Panel title={t.panel} className="admin-panel lib">
      <p className="lib__owner">{t.ownerOnly}</p>
      <div className="lib__filters">
        <div className="lib__types" role="group" aria-label={t.types}>
          {(['all', ...TYPES] as const).map((k) => (
            <button key={k} type="button" className="chip lib__type" aria-pressed={type === k} onClick={() => setType(k)}>
              {k === 'all' ? t.all : t.type[k]} <span className="lib__count">{k === 'all' ? total : counts[k]}</span>
            </button>
          ))}
        </div>
        {games.length > 1 && (
          <label className="lib__game-filter">
            {t.sourceGame}
            <select value={game} onChange={(e) => setGame(e.target.value)}>
              <option value="">{t.allGames}</option>
              {games.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>

      {shown.length === 0 && <EmptyState title={t.emptyFilter} />}
      {games
        .filter((g) => shown.some((e) => e.sourceGameId === g.id))
        .map((g) => (
          <section key={g.id} aria-label={t.gameRegion(g.name)} className="lib-game">
            <header className="lib-game__head">
              <h3 className="lib-game__name">{g.name}</h3>
              <p className="lib-game__score">
                {t.score(g.score)}
                {entries.filter((e) => e.sourceGameId === g.id).every((e) => e.status === 'suspended') && <span className="lib-entry__suspended">{t.suspended}</span>}
              </p>
              <Button variant="danger" onClick={() => setConfirm({ kind: 'game', id: g.id, name: g.name })}>
                {t.removeGame}
              </Button>
            </header>
            <ul className="lib-game__entries">
              {shown
                .filter((e) => e.sourceGameId === g.id)
                .map((e) => (
                  <Entry key={e.id} entry={e} onDelete={() => setConfirm({ kind: 'entry', id: e.id })} />
                ))}
            </ul>
          </section>
        ))}

      {confirm && (
        <ConfirmDialog
          title={confirm.kind === 'entry' ? t.confirmEntry : t.confirmGame(confirm.name)}
          confirmLabel={confirm.kind === 'entry' ? t.remove : t.removeGameConfirm}
          cancelLabel={t.cancel}
          busy={busy}
          error={deleteError}
          onConfirm={() => void remove(confirm)}
          onCancel={() => {
            setConfirm(null);
            setDeleteError(null);
          }}
        >
          {t.confirmText}
        </ConfirmDialog>
      )}
    </Panel>
  );
}
