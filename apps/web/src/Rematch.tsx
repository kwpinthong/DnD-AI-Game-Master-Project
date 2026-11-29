import type { GameView, Member } from '@isekai/protocol';
import { useCallback, useEffect, useRef, useState } from 'react';
import { getGame, rematchReadyCall, rematchSessionCall } from './game-api.ts';
import { connectRoom } from './room-api.ts';
import { loadKnownSessions } from './session.ts';
import { Button } from './ui/Button.tsx';
import { rematchText as t } from './ui/strings.ts';

/**
 * ISK-024: "เล่นรอบใหม่" on the end page of a game (finished or closed early). x/y and the marks come from
 * GET /api/game (`members[].rematchReady`, after a reload too) and the socket (`rematch_ready`); `rematch_started`
 * (or the press that made the round) asks POST /api/game/rematch/session once and hands the new token to
 * `onEnterRound`. An older round has no button, only [ไปรอบล่าสุด] (`round.latestGameId`).
 */
export function RematchPanel({
  apiBaseUrl,
  token,
  onEnterRound,
  onOpenRound,
}: {
  apiBaseUrl: string;
  token: string;
  /** The new round's member + token (the app stores them and opens its character step). */
  onEnterRound: (member: Member, token: string) => void;
  /** The end page of the round before, by its kept token. */
  onOpenRound: (token: string) => void;
}) {
  const [game, setGame] = useState<GameView | null>(null);
  const [busy, setBusy] = useState(false);
  const [aiDown, setAiDown] = useState<string>();
  const [entry, setEntry] = useState<'idle' | 'entering' | { failed: string }>('idle');
  const entering = useRef(false);
  const enterRound = useRef(onEnterRound);
  enterRound.current = onEnterRound;

  const load = useCallback(async () => {
    const result = await getGame(apiBaseUrl, token);
    // A refused session (kicked, expired) has no round to play: the panel goes.
    setGame(result.kind === 'ok' ? result.game : null);
    return result.kind === 'ok' ? result.game : null;
  }, [apiBaseUrl, token]);

  const enter = useCallback(async () => {
    if (entering.current) return;
    entering.current = true;
    setEntry('entering');
    const result = await rematchSessionCall(apiBaseUrl, token);
    if (result.kind === 'ok') return enterRound.current(result.member, result.token);
    entering.current = false;
    setEntry({ failed: result.message });
  }, [apiBaseUrl, token]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    let dropped = false;
    const connection = connectRoom(apiBaseUrl, token, {
      status(status) {
        if (status === 'reconnecting') dropped = true;
        // Back after a drop: a round may have started meanwhile, so read GET /api/game again.
        else if (status === 'online' && dropped) {
          dropped = false;
          void load();
        }
      },
      room() {},
      entry() {},
      actionReply() {},
      whisperReply() {},
      fatal() {},
      rematchReady: (memberId, ready) => setGame((g) => g && { ...g, members: g.members.map((m) => (m.id === memberId ? { ...m, rematchReady: ready } : m)) }),
      rematchStarted: () => void enter(),
    });
    return () => connection.close();
  }, [apiBaseUrl, token, load, enter]);

  if (!game) return null;
  const players = game.members.filter((m) => m.role === 'player');
  const mine = Boolean(game.members.find((m) => m.id === game.you.memberId)?.rematchReady);
  const round = game.round;
  const latest = round?.latestGameId ?? null;
  const previous = round?.previousGameId ? loadKnownSessions()?.find((s) => s.gameId === round.previousGameId) : undefined;

  async function press() {
    setBusy(true);
    setAiDown(undefined);
    const result = await rematchReadyCall(apiBaseUrl, token, !mine);
    if (result.kind === 'ok') setGame(result.game);
    if (result.kind === 'blocked') setAiDown(result.message);
    // Anything but a plain answer (409 not_latest_round, 503, a drop): the server knows which round is the latest.
    const next = result.kind === 'ok' && !result.game.members.filter((m) => m.role === 'player').every((m) => m.rematchReady) ? result.game : await load();
    setBusy(false);
    // Our own press made the round (the last ready): on to it. A 409 / 503 only shows [ไปรอบล่าสุด].
    if (result.kind === 'ok' && next?.round?.latestGameId) void enter();
  }

  return (
    <section className="rematch" aria-label={t.title}>
      {round && (
        <p className="rematch__round">
          <strong>{t.round(round.roundNo)}</strong>
          {previous && (
            <Button className="rematch__act" onClick={() => onOpenRound(previous.token)}>
              {t.previous(round.roundNo - 1)}
            </Button>
          )}
        </p>
      )}
      {typeof entry === 'object' && (
        <div role="alert" className="rematch__bar">
          <p>{t.failed(entry.failed)}</p>
          <Button variant="primary" className="rematch__act" onClick={() => void enter()}>
            {t.retry}
          </Button>
        </div>
      )}
      {aiDown && (
        <div role="alert" className="rematch__bar">
          <p>{t.aiDown(aiDown)}</p>
        </div>
      )}
      {latest ? (
        <Button variant="primary" className="rematch__act" loading={entry === 'entering'} loadingText={t.entering} onClick={() => void enter()}>
          {t.latest}
        </Button>
      ) : (
        <>
          <p role="status">{t.count(players.filter((m) => m.rematchReady).length, players.length)}</p>
          <ul aria-label={t.listLabel} className="rematch__list">
            {players.map((m) => (
              <li key={m.id}>
                {m.name} <span className="rematch__mark">{m.rematchReady ? t.ready : t.notReady}</span>
              </li>
            ))}
          </ul>
          {game.you.role === 'player' && (
            <Button
              variant={mine ? 'secondary' : 'primary'}
              className="rematch__act"
              aria-pressed={mine}
              loading={busy || entry === 'entering'}
              loadingText={entry === 'entering' ? t.entering : mine ? t.cancel : t.play}
              onClick={() => void press()}
            >
              {mine ? t.cancel : t.play}
            </Button>
          )}
        </>
      )}
    </section>
  );
}
