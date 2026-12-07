import { HealthResponse, type GameView, type Member } from '@isekai/protocol';
import { useEffect, useState } from 'react';
import { CreateGameForm } from './CreateGameForm.tsx';
import { JoinForm } from './JoinForm.tsx';
import { Lobby } from './Lobby.tsx';
import { GameHistory, GameSummaryPage } from './GameHistory.tsx';
import { MyStyle } from './MyStyle.tsx';
import { MyGames, type MyGameOpen } from './MyGames.tsx';
import { getGame } from './game-api.ts';
import { takeLateJoin } from './late-join.ts';
import { apiUrl, fetchMe, fetchWithTimeout, loadKnownSessions, loadToken, rememberSession, saveToken, type KnownSession } from './session.ts';
import keyart from './assets/illustrations/home-keyart.webp';
import { AppShell, Button, ErrorState, Skeleton, type ShellView } from './ui/index.ts';
import './pregame.css';
import './home-art.css';
import { lateJoinText } from './ui/strings.ts';

type Status = 'checking' | 'connected' | 'unreachable';

async function checkHealth(baseUrl: string, signal: AbortSignal): Promise<Status> {
  try {
    const res = await fetchWithTimeout(apiUrl(baseUrl, '/health'), {}, signal);
    const body = HealthResponse.safeParse(await res.json());
    return res.ok && body.success && body.data.db === 'connected' ? 'connected' : 'unreachable';
  } catch {
    return 'unreachable';
  }
}

/** ISK-137: players never see the server's own status text; only a wait bar or the failure with a retry. */
const homeText = {
  checking: 'กำลังตรวจสอบ server…',
  restoring: 'กำลังเข้าเกม…',
  down: 'ต่อไม่ได้ ตอนนี้ติดต่อ server ไม่ได้ ลองใหม่อีกครั้งในอีกสักครู่',
  retry: 'ลองใหม่',
  lead: 'ถูกอัญเชิญไปต่างโลกพร้อมเพื่อน AI เล่าเรื่องและคุมเกม การตัดสินใจทุกครั้งเปลี่ยนกรรมของเจ้า',
  create: 'สร้างเกม',
  join: 'เข้าร่วมเกม',
} as const;

/** 'restoring' while a kept token is being checked with GET /api/me. */
/** `game` is set right after creating a game (or from เกมของฉัน, then `enter`), so the lobby opens without another request. */
type Auth =
  | { state: 'restoring' }
  | { state: 'guest' }
  | { state: 'member'; member: Member; token: string; game?: GameView; enter?: boolean | 'round' };

export function App({ apiBaseUrl }: { apiBaseUrl: string }) {
  const [status, setStatus] = useState<Status>('checking');
  const [auth, setAuth] = useState<Auth>(() => (loadToken() ? { state: 'restoring' } : { state: 'guest' }));
  const [guestView, setGuestView] = useState<'join' | 'create'>('join');
  /** ISK-022: the join form asks only for the PIN of this kept game (its session expired). */
  const [rejoin, setRejoin] = useState<{ inviteCode: string; name: string } | null>(null);
  /** ISK-022: the end page of a kept game, opened from เกมของฉัน (its token). */
  const [summary, setSummary] = useState<string | null>(null);
  /** ISK-135: the view the top bar picked (no router, the URL stays). */
  const [view, setView] = useState<ShellView>('home');
  /** The play room is open (reported by the lobby). */
  const [playing, setPlaying] = useState(false);
  /** A line the join form opens with (ISK-016: the seat was given back). */
  const [notice, setNotice] = useState<string>();

  /** Bumped by [ลองใหม่] to ask /health again. */
  const [healthTry, setHealthTry] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    checkHealth(apiBaseUrl, controller.signal).then((next) => {
      if (!controller.signal.aborted) setStatus(next);
    });
    return () => controller.abort();
  }, [apiBaseUrl, healthTry]);

  function retryHealth() {
    setStatus('checking');
    setHealthTry((n) => n + 1);
  }

  useEffect(() => {
    const token = loadToken();
    if (!token) return;
    let cancelled = false;
    fetchMe(apiBaseUrl, token).then((member) => {
      if (cancelled) return;
      if (member === null) {
        saveToken(null);
        if (takeLateJoin(token)) setNotice(lateJoinText.expired);
      }
      // A login kept from before the game list existed joins the list too.
      if (member && member !== 'unreachable') rememberSession({ token, gameId: member.gameId, playerName: member.name });
      // Server unreachable: keep the token for the next visit, show the form meanwhile.
      setAuth(member && member !== 'unreachable' ? { state: 'member', member, token } : { state: 'guest' });
    });
    return () => {
      cancelled = true;
    };
  }, [apiBaseUrl]);

  function joined(member: Member, token: string, game?: GameView, enter: boolean | 'round' = false) {
    saveToken(token);
    setView('home');
    // ISK-022: a join of the same game again replaces its row (new token); the lobby adds the name and the code.
    rememberSession({ token, gameId: member.gameId, playerName: member.name, ...(game ? { gameName: game.name, inviteCode: game.inviteCode } : {}) });
    setRejoin(null);
    setNotice(undefined);
    setAuth({ state: 'member', member, token, ...(game ? { game } : {}), enter });
  }

  /** ISK-024: the new round's token (the old rows stay): on to its character step. */
  async function enterRound(member: Member, token: string) {
    // ISK-103: the round's own phase decides the page (started: Play, lobby: character step); a failed read opens the lobby.
    const result = await getGame(apiBaseUrl, token);
    setView('home');
    setSummary(null);
    if (result.kind === 'ok') joined(member, token, result.game, 'round');
    else joined(member, token);
  }

  /** ISK-022: a row of เกมของฉัน pressed. */
  function openGame(open: MyGameOpen) {
    if (open.kind === 'summary') return setSummary(open.session.token);
    if (open.kind === 'rejoin') return askPin(open.session);
    const { game, session } = open;
    const name = game.members.find((m) => m.id === game.you.memberId)?.name ?? session.playerName ?? '';
    joined({ id: game.you.memberId, gameId: game.id, name }, session.token, game, true);
  }

  /** The join form with the kept code + name of that game (ISK-022), or blank when this device has neither. */
  function askPin(row: KnownSession | undefined) {
    setView('home');
    setGuestView('join');
    setRejoin(row?.inviteCode && row.playerName ? { inviteCode: row.inviteCode, name: row.playerName } : null);
  }

  /** The server refused the session (kicked or expired): back to the join form, asking for the PIN of that game (ISK-022). */
  function sessionLost() {
    if (auth.state === 'member') {
      // ISK-016: the session went while they were still preparing: their seat was given back.
      setNotice(takeLateJoin(auth.token) ? lateJoinText.expired : undefined);
      // ISK-022 keeps the row (no forget) so เกมของฉัน still lists it.
      askPin(loadKnownSessions()?.find((s) => s.token === auth.token));
    }
    saveToken(null);
    setGuestView('join');
    setAuth({ state: 'guest' });
  }

  /** Leaves the screen only (GEN-112): the session and the game stay, so the game stays on the list and name + PIN still enter it. */
  function leave() {
    saveToken(null);
    setAuth({ state: 'guest' });
  }

  return (
    // Q-265: the play room is its own page: the app header is not rendered at all while it is open (nothing left behind to tab to).
    <main className={playing ? 'app--play' : undefined}>
      {!playing && (
        <AppShell view={view} onView={setView} />
      )}
      {!playing && view === 'games' && (
        <>
          {summary ? (
            <GameSummaryPage apiBaseUrl={apiBaseUrl} token={summary} onBack={() => setSummary(null)} onEnterRound={enterRound} />
          ) : (
            <>
              <MyGames
                apiBaseUrl={apiBaseUrl}
                onOpen={openGame}
                onCreate={() => {
                  setView('home');
                  setGuestView('create');
                }}
              />
              <GameHistory apiBaseUrl={apiBaseUrl} onClose={() => setView('home')} onEnterRound={enterRound} />
            </>
          )}
        </>
      )}
      {!playing && view === 'style' && <MyStyle apiBaseUrl={apiBaseUrl} onClose={() => setView('home')} />}
      {view === 'home' && auth.state === 'guest' && guestView === 'join' && (
        <div className="home">
          {/* the painting has no words in it, so it is decoration */}
          <img className="home__art" src={keyart} alt="" width={1024} height={683} />
          <div className="home__hero">
            <h2 className="home__title">Isekai Chronicles</h2>
            <p className="home__lead">{homeText.lead}</p>
            <div className="home__actions">
              <Button variant="ornate" onClick={() => setGuestView('create')}>
                {homeText.create}
              </Button>
              <Button
                onClick={() => {
                  const field = document.getElementById('join-inviteCode');
                  field?.scrollIntoView?.({ block: 'center' });
                  field?.focus();
                }}
              >
                {homeText.join}
              </Button>
            </div>
            {status === 'checking' && <Skeleton lines={1} label={homeText.checking} />}
            {status === 'unreachable' && (
              <>
                <ErrorState message={homeText.down} />
                <Button onClick={retryHealth}>{homeText.retry}</Button>
              </>
            )}
          </div>
          <JoinForm
            key={rejoin ? `${rejoin.inviteCode} ${rejoin.name}` : 'blank'}
            apiBaseUrl={apiBaseUrl}
            onJoined={joined}
            {...(rejoin ? { rejoin } : {})}
            {...(notice ? { notice } : {})}
          />
        </div>
      )}
      {view === 'home' && auth.state === 'guest' && guestView === 'create' && (
        <CreateGameForm apiBaseUrl={apiBaseUrl} onCreated={joined} onBack={() => setGuestView('join')} />
      )}
      {view === 'home' && auth.state === 'restoring' && <Skeleton lines={2} label={homeText.restoring} />}
      {auth.state === 'member' && (
        // Stays mounted (hidden) under the other views so the lobby keeps its state.
        <section aria-label="ผู้เล่น" hidden={view !== 'home' && !playing}>
          {!playing && (
            <>
              <p>
                เข้าเกมแล้ว: <strong>{auth.member.name}</strong>
              </p>
              <button type="button" onClick={leave}>
                ออกจากเกม
              </button>
            </>
          )}
          <Lobby
            key={auth.token}
            apiBaseUrl={apiBaseUrl}
            token={auth.token}
            {...(auth.game ? { initial: auth.game } : {})}
            enter={auth.enter ?? false}
            onSessionLost={sessionLost}
            onEnterRound={enterRound}
            onPlayingChange={setPlaying}
            onGameList={() => setView('games')}
            onLeave={() => {
              leave();
              setView('games');
            }}
          />
        </section>
      )}
    </main>
  );
}
