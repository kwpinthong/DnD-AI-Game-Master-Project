import { CLOSE_REASON_MAX, type AdminGameRow } from '@isekai/protocol';
import { useEffect, useId, useRef, useState } from 'react';
import { closeAdminGame, fetchAdminGames } from './admin-api.ts';
import { AdminMembers } from './AdminMembers.tsx';
import { useCompact } from './play/chat/useCompact.ts';
import { Button } from './ui/Button.tsx';
import { ConfirmDialog } from './ui/ConfirmDialog.tsx';
import { EmptyState, ErrorState, Skeleton } from './ui/parts.tsx';
import { ResponsiveTable } from './ui/ResponsiveTable.tsx';
import { PlayerMemoryPanel } from './PlayerMemoryPanel.tsx';
import { adminGamesText as t, playerMemoryText as m } from './ui/strings.ts';
import './ui/confirm-dialog.css';
import './library.css';
import './admin.css';

/** Compared like the server does (ISK-001): trim + NFC. */
const sameName = (a: string, b: string) => a.trim().normalize('NFC') === b.trim().normalize('NFC');
/** The reason box counts code points, like the server's limit. */
const codePoints = (s: string) => [...s];

function statusText(g: AdminGameRow): string {
  if (g.phase !== 'ended') return t.phase[g.phase];
  return g.endedReason === 'closed' ? t.phase.closed : t.phase.ended;
}

/** A word badge (never colour alone): playing = accent, closed by the owner = danger, the rest muted. */
function StatusBadge({ game }: { game: AdminGameRow }) {
  const tone = game.phase === 'playing' ? 'playing' : game.phase === 'ended' && game.endedReason === 'closed' ? 'closed' : 'idle';
  return <span className={`badge badge--status-${tone}`}>{statusText(game)}</span>;
}

const COLUMNS = [
  { key: 'name', header: t.head.name, rowHeader: true },
  { key: 'status', header: t.head.status },
  { key: 'day', header: t.head.day },
  { key: 'players', header: t.head.players },
  { key: 'last', header: t.head.last },
  { key: 'ai', header: t.head.ai },
  { key: 'actions', header: t.head.actions },
] as const;

/**
 * ISK-002: the admin page's เกม tab. Every game in the server's order (ISK-001's GET /api/admin/games) and the
 * early close of one that has not ended, behind a dialog that wants the game's name typed.
 */
export function AdminGames({ apiBaseUrl, token, onForbidden }: { apiBaseUrl: string; token: string; onForbidden: (message: string) => void }) {
  const compact = useCompact();
  const [games, setGames] = useState<AdminGameRow[] | 'loading' | { error: string }>('loading');
  const [attempt, setAttempt] = useState(0);
  const [closing, setClosing] = useState<AdminGameRow | null>(null);
  const [shown, setShown] = useState<string | null>(null);
  /** ISK-099: the game whose players' memory is shown under the table. */
  const [viewing, setViewing] = useState<AdminGameRow | null>(null);
  const onForbiddenRef = useRef(onForbidden);
  onForbiddenRef.current = onForbidden;

  useEffect(() => {
    let live = true;
    setGames('loading');
    void fetchAdminGames(apiBaseUrl, token).then((result) => {
      if (!live) return;
      if (result.kind === 'forbidden') return onForbiddenRef.current(result.message);
      setGames(result.kind === 'ok' ? result.data.games : { error: result.message });
    });
    return () => {
      live = false;
    };
  }, [apiBaseUrl, token, attempt]);

  if (games === 'loading') return <Skeleton lines={4} label={t.loading} />;
  if (!Array.isArray(games)) return <ErrorState message={games.error} onRetry={() => setAttempt((n) => n + 1)} />;
  if (games.length === 0) return <EmptyState title={t.empty} />;
  const shownGame = games.find((g) => g.id === shown);
  // ISK-020: the game's players open under the list; pressed again they close.
  const nameButton = (g: AdminGameRow) => (
    <button type="button" className="agames__name" aria-expanded={shown === g.id} onClick={() => setShown((id) => (id === g.id ? null : g.id))}>
      {g.name}
    </button>
  );
  const actions = (g: AdminGameRow) => (
    <div className="admin-actions">
      <Button className="btn--sm" aria-label={m.open(g.name)} aria-pressed={viewing?.id === g.id} onClick={() => setViewing(g)}>
        {m.openShort}
      </Button>
      {g.phase !== 'ended' && (
        <Button className="btn--sm" variant="danger" aria-label={t.closeLabel(g.name)} onClick={() => setClosing(g)}>
          {t.close}
        </Button>
      )}
    </div>
  );

  return (
    <>
      {compact ? (
        <ul className="agames-cards" aria-label={t.title}>
          {games.map((g) => (
            <li key={g.id} className="agames-card">
              <div className="agames-card__head">
                {nameButton(g)}
                <StatusBadge game={g} />
              </div>
              <p className="agames-card__meta">{[g.day === null ? null : t.day(g.day), t.players(g.playerCount), `$${g.aiUsd.toFixed(2)}`].filter(Boolean).join(' · ')}</p>
              {actions(g)}
            </li>
          ))}
        </ul>
      ) : (
      <ResponsiveTable
        label={t.title}
        columns={COLUMNS}
        empty={t.empty}
        rows={games.map((g) => ({
          name: nameButton(g),
          status: <StatusBadge game={g} />,
          day: g.day === null ? '-' : t.day(g.day),
          players: g.playerCount,
          last: g.lastActionAt === null ? '-' : new Date(g.lastActionAt).toLocaleString('th-TH', { hour12: false }),
          ai: `$${g.aiUsd.toFixed(2)}`,
          actions: actions(g),
        }))}
      />
      )}
      {shownGame && <AdminMembers key={shownGame.id} apiBaseUrl={apiBaseUrl} token={token} game={shownGame} onForbidden={onForbidden} />}
      {viewing && (
        <>
          <h3>
            {m.title}: {viewing.name}
          </h3>
          <PlayerMemoryPanel key={viewing.id} apiBaseUrl={apiBaseUrl} token={token} gameId={viewing.id} onForbidden={onForbidden} />
        </>
      )}
      {closing && (
        <CloseGameDialog
          apiBaseUrl={apiBaseUrl}
          token={token}
          game={closing}
          onForbidden={onForbidden}
          onCancel={() => setClosing(null)}
          onClosed={(row) => {
            setGames((list) => (Array.isArray(list) ? list.map((g) => (g.id === row.id ? row : g)) : list));
            setClosing(null);
          }}
        />
      )}
    </>
  );
}

function CloseGameDialog({
  apiBaseUrl,
  token,
  game,
  onForbidden,
  onCancel,
  onClosed,
}: {
  apiBaseUrl: string;
  token: string;
  game: AdminGameRow;
  onForbidden: (message: string) => void;
  onCancel: () => void;
  onClosed: (row: AdminGameRow) => void;
}) {
  const id = useId();
  const [typed, setTyped] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // A second press before React re-renders the disabled button must not send again.
  const sending = useRef(false);

  async function confirm() {
    if (sending.current) return;
    sending.current = true;
    setBusy(true);
    setError(null);
    const result = await closeAdminGame(apiBaseUrl, token, game.id, { confirmName: typed, ...(reason.trim() ? { reason } : {}) });
    sending.current = false;
    setBusy(false);
    if (result.kind === 'ok') onClosed(result.data);
    else if (result.kind === 'forbidden') onForbidden(result.message);
    else setError(result.message);
  }

  return (
    <ConfirmDialog
      className="close-dialog"
      framed
      solidDanger
      title={t.confirmTitle(game.name)}
      confirmLabel={t.confirm}
      busyLabel={t.sending}
      cancelLabel={t.cancel}
      busy={busy}
      error={error}
      confirmDisabled={!sameName(typed, game.name)}
      onConfirm={() => void confirm()}
      onCancel={onCancel}
      extra={
        <>
          <label className="close-dialog__field">
            {t.typeName}
            <input value={typed} placeholder={game.name} autoComplete="off" onChange={(e) => setTyped(e.target.value)} />
          </label>
          <div className="close-dialog__field">
            <label htmlFor={`${id}reason`}>{t.reason}</label>
            <textarea
              id={`${id}reason`}
              value={reason}
              rows={3}
              aria-describedby={`${id}count`}
              onChange={(e) => setReason(codePoints(e.target.value).slice(0, CLOSE_REASON_MAX).join(''))}
            />
            <small id={`${id}count`} className="close-dialog__count">
              {codePoints(reason).length}/{CLOSE_REASON_MAX}
            </small>
          </div>
        </>
      }
    >
      {game.phase === 'playing' ? t.withSummary : t.noSummary} {t.undo}
    </ConfirmDialog>
  );
}
