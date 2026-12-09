import type { ScreenId } from '@isekai/protocol/contract';
import { defaultScenario } from '@isekai/protocol';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { AdminDashboard, AdminLogin } from '../AdminDashboard.tsx';
import { AdminGames } from '../AdminGames.tsx';
import { GameClosedModal, type GameClosure } from '../GameClosed.tsx';
import { App } from '../App.tsx';
import { CharacterScreen } from '../CharacterScreen.tsx';
import { CreateGameForm } from '../CreateGameForm.tsx';
import { GameSummaryPage } from '../GameHistory.tsx';
import { JoinForm } from '../JoinForm.tsx';
import { LearningLibrary } from '../LearningLibrary.tsx';
import { GameDataEditor } from '../GameDataEditor.tsx';
import { Lobby } from '../Lobby.tsx';
import { MyGames } from '../MyGames.tsx';
import { MyStyle } from '../MyStyle.tsx';
import { OriginCard } from '../OriginCard.tsx';
import { PlayRoom } from '../PlayRoom.tsx';
import { ScenarioEditor, ScenarioViewer } from '../ScenarioEditor.tsx';
import { VoteReview } from '../VoteReview.tsx';
import { StyleEval } from '../StyleEval.tsx';
import { StylePanel } from '../StylePanel.tsx';
import { StyleReview } from '../StyleReview.tsx';
import { NpcLibrary } from '../NpcLibrary.tsx';
import { FeedbackAdmin } from '../FeedbackAdmin.tsx';
import { scenarioById } from '../mock/scenarios.ts';
import { FeedbackFrame, GmConsoleFrame, SharedStatesFrame } from './previews.tsx';

/**
 * What the gallery renders for each contract screen (GEN-100): the page that exists today (pre-v2) or a
 * stand-in, or null = no page yet. When GEN-088..091 build a screen they change its entry here.
 */
export interface FrameContext {
  baseUrl: string;
  token: string;
  /** The mock scenario of the frame (ISK-019: the create form's draft comes from it). */
  scenario: string;
}

export interface ScreenView {
  /** The component shown, as the code names it. */
  page: string;
  /** It talks to the play-room socket: the frame gets the simulate buttons. */
  socket: boolean;
  render: ((ctx: FrameContext) => ReactNode) | null;
}

const noop = () => {};

/** ISK-146: an editable scenario editor; the invalid / saving / saved states are reached the way a GM would. */
function EditableScenario({ state }: { state: string }) {
  const [value, setValue] = useState(() => {
    const s = defaultScenario();
    if (state === 'scenario-edit-invalid') s.timeline[0]!.phase = 'BOGUS' as never;
    return s;
  });
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (ready || !/saving|saved/.test(state)) return;
    setReady(true);
    document.querySelector<HTMLButtonElement>('.scen__bar button')?.click();
  });
  return <ScenarioEditor value={value} onChange={setValue} onSave={() => (state.endsWith('saving') ? new Promise<void>(() => {}) : Promise.resolve())} />;
}

/** ISK-002: in the app the lobby shows the close; here the frame does, kept inside it (`gallery-inline`). */
function PlayFrame({ baseUrl, token }: FrameContext) {
  const [closed, setClosed] = useState<GameClosure | null>(null);
  if (closed) {
    return (
      <div className="gallery-inline">
        <GameClosedModal closed={closed} onSummary={noop} onHome={noop} />
      </div>
    );
  }
  return <PlayRoom apiBaseUrl={baseUrl} token={token} onBack={noop} onGameList={noop} onNeedCharacter={noop} onSessionLost={noop} onClosed={setClosed} />;
}
const playRoom = (ctx: FrameContext) => <PlayFrame {...ctx} />;
const PLAY: ScreenView = { page: 'PlayRoom', socket: true, render: playRoom };
/** The end page (GEN-091): the reveal and the rating are two parts of the same page. */
const END: ScreenView = {
  page: 'GameSummaryPage',
  socket: false,
  render: ({ baseUrl, token }) => (
    <div className="preview">
      <GameSummaryPage apiBaseUrl={baseUrl} token={token} onBack={noop} onEnterRound={noop} />
    </div>
  ),
};
/** The mock admin routes answer any token; the real page gets one from the admin code (AdminDashboard). */
const MOCK_ADMIN_TOKEN = 'mock-admin';

/** ISK-020 C6: a 401 goes to the admin code page, as AdminDashboard does. */
function AdminGamesFrame({ baseUrl, scenario }: { baseUrl: string; scenario: string }) {
  const [signedOut, setSignedOut] = useState<string | null>(null);
  const frame = useRef<HTMLDivElement>(null);
  // ISK-166: admin-games-closing / admin-games-members press the buttons a person would (gallery only), so a still
  // screenshot shows the dialog with the name typed / a game's members. Waits for the list, at most 40 x 100 ms.
  useEffect(() => {
    if (scenario !== 'admin-games-closing' && scenario !== 'admin-games-members') return;
    let tries = 0;
    const timer = window.setInterval(() => {
      const root = frame.current;
      if (!root || ++tries > 40) return window.clearInterval(timer);
      if (scenario === 'admin-games-members') {
        const names = root.querySelectorAll<HTMLButtonElement>('button[aria-expanded="false"]');
        if (names.length < 3) return;
        names[2]!.click(); // the game that is playing
      } else {
        const close = root.querySelector<HTMLButtonElement>('button[aria-label^="ปิดเกม "]');
        if (!close) return;
        close.click();
        window.setTimeout(() => {
          const input = document.querySelector<HTMLInputElement>('[role="alertdialog"] input');
          if (!input) return;
          Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, input.placeholder);
          input.dispatchEvent(new Event('input', { bubbles: true }));
        }, 50);
      }
      window.clearInterval(timer);
    }, 100);
    return () => window.clearInterval(timer);
  }, [scenario]);
  return (
    <div className="preview gallery-inline" ref={frame}>
      {signedOut === null ? (
        <AdminGames apiBaseUrl={baseUrl} token={MOCK_ADMIN_TOKEN} onForbidden={setSignedOut} />
      ) : (
        <AdminLogin apiBaseUrl={baseUrl} notice={signedOut} onSignedIn={() => setSignedOut(null)} />
      )}
    </div>
  );
}

export const SCREEN_VIEWS: Record<ScreenId, ScreenView> = {
  home: {
    page: 'App',
    socket: false,
    // ISK-022: a เกมของฉัน scenario lists its own rows (the app reads this browser's, shared by every frame).
    render: ({ baseUrl, scenario }) => {
      const rows = scenarioById(scenario).myGames;
      return rows ? <MyGames apiBaseUrl={baseUrl} sessions={rows} onOpen={noop} /> : <App apiBaseUrl={baseUrl} />;
    },
  },
  join: { page: 'JoinForm', socket: false, render: ({ baseUrl }) => <JoinForm apiBaseUrl={baseUrl} onJoined={noop} /> },
  'create-game': {
    page: 'CreateGameForm',
    socket: false,
    render: ({ baseUrl, scenario }) => {
      const draft = scenarioById(scenario).createDraft;
      return <CreateGameForm apiBaseUrl={baseUrl} onCreated={noop} onBack={noop} {...(draft ? { draft } : {})} />;
    },
  },
  'scenario-editor': {
    // ISK-019: the editor itself is a step of the create form (`create-filled`); after creation the GM reads it.
    page: 'ScenarioViewer',
    socket: false,
    render: ({ baseUrl, token, scenario }) =>
      scenario.startsWith('scenario-edit') ? <EditableScenario state={scenario} /> : <ScenarioViewer apiBaseUrl={baseUrl} token={token} onClose={noop} onSessionLost={noop} />,
  },
  lobby: {
    page: 'Lobby',
    socket: false,
    // `gallery-inline` keeps a closed game's modal (ISK-002) inside the frame
    render: ({ baseUrl, token }) => (
      <div className="gallery-inline">
        <Lobby apiBaseUrl={baseUrl} token={token} onSessionLost={noop} />
      </div>
    ),
  },
  character: {
    page: 'CharacterScreen',
    socket: false,
    render: ({ baseUrl, token }) => <CharacterScreen apiBaseUrl={baseUrl} token={token} onBack={noop} onSessionLost={noop} />,
  },
  'origin-card': {
    page: 'OriginCard',
    socket: false,
    // `origin-inline` keeps the card's fixed veil inside the frame
    render: ({ baseUrl, token }) => (
      <div className="origin-inline">
        <OriginCard apiBaseUrl={baseUrl} token={token} onClose={noop} />
      </div>
    ),
  },
  'play-top-bar': PLAY,
  'play-place': PLAY,
  'play-feed': PLAY,
  'play-private': PLAY,
  'play-hit': PLAY,
  'play-changes': PLAY,
  'play-npc': PLAY,
  'play-self': PLAY,
  'play-companions': PLAY,
  'play-inventory': PLAY,
  'play-action': PLAY,
  'play-lock': PLAY,
  'play-astral': PLAY,
  // ISK-154: the contract only; the map screens come in #4-#6.
  // ISK-156: the player's map opens over the play room.
  'play-map': { page: 'PlayRoom (แผนที่)', socket: true, render: ({ baseUrl, token }) => <PlayRoom apiBaseUrl={baseUrl} token={token} onBack={noop} onGameList={noop} onNeedCharacter={noop} onSessionLost={noop} startWithMap /> },
  // ISK-158: the GM console; press the 'แผนที่' tab
  'gm-map': {
    page: 'GmConsole (แท็บแผนที่)',
    socket: false,
    render: ({ baseUrl, token }) => (
      <div className="preview">
        <GmConsoleFrame apiBaseUrl={baseUrl} token={token} />
      </div>
    ),
  },
  'gm-console': {
    page: 'GmConsole',
    socket: false,
    render: ({ baseUrl, token }) => (
      <div className="preview">
        <GmConsoleFrame apiBaseUrl={baseUrl} token={token} />
      </div>
    ),
  },
  ending: END,
  'ending-rating': END,
  'learning-library': {
    page: 'LearningLibrary',
    socket: false,
    render: ({ baseUrl, scenario }) => (
      <div className="preview">
        {scenario.startsWith('npc-library') ? (
          <NpcLibrary apiBaseUrl={baseUrl} token={MOCK_ADMIN_TOKEN} onForbidden={noop} />
        ) : (
          <LearningLibrary apiBaseUrl={baseUrl} token={MOCK_ADMIN_TOKEN} onForbidden={noop} />
        )}
      </div>
    ),
  },
  // ISK-148: admin-login* show the code page, admin-usage* the signed-in page (the gallery has no session of its own).
  'ai-usage': {
    page: 'AdminDashboard',
    socket: false,
    render: ({ baseUrl, scenario }) =>
      scenario.startsWith('admin-login') ? (
        <div className="preview gallery-inline">
          <AdminLogin apiBaseUrl={baseUrl} onSignedIn={noop} {...(scenario === 'admin-login-error' ? { notice: 'หน้านี้สำหรับเจ้าของ server เท่านั้น' } : {})} />
        </div>
      ) : (
        <AdminDashboard apiBaseUrl={baseUrl} signedInAs={scenario.startsWith('admin-usage') ? MOCK_ADMIN_TOKEN : ''} />
      ),
  },
  'my-style': { page: 'MyStyle', socket: false, render: ({ baseUrl }) => (
      <>
        <MyStyle apiBaseUrl={baseUrl} />
        <SharedStatesFrame />
      </>
    ),
  },
  'game-data': {
    page: 'GameDataEditor',
    socket: false,
    render: ({ baseUrl }) => (
      <div className="preview">
        <GameDataEditor apiBaseUrl={baseUrl} token={MOCK_ADMIN_TOKEN} onForbidden={noop} />
      </div>
    ),
  },
  // GEN-168
  'vote-review': {
    page: 'VoteReview',
    socket: false,
    // ISK-151: style-review* shows the ทบทวนสำนวน page, the rest the 👎 page (VoteReview + StylePanel + StyleEval).
    render: ({ baseUrl, scenario }) => (
      <div className="preview">
        {scenario.startsWith('style-review') ? (
          <StyleReview apiBaseUrl={baseUrl} token={MOCK_ADMIN_TOKEN} onForbidden={noop} />
        ) : (
          <>
            <VoteReview apiBaseUrl={baseUrl} token={MOCK_ADMIN_TOKEN} onForbidden={noop} />
            <StylePanel apiBaseUrl={baseUrl} token={MOCK_ADMIN_TOKEN} onForbidden={noop} />
            <StyleEval apiBaseUrl={baseUrl} token={MOCK_ADMIN_TOKEN} onForbidden={noop} />
          </>
        )}
      </div>
    ),
  },
  // ISK-002: the close dialog stays inside the frame (`gallery-inline`).
  'admin-games': { page: 'AdminGames', socket: false, render: ({ baseUrl, scenario }) => <AdminGamesFrame baseUrl={baseUrl} scenario={scenario} /> },
  // ISK-011
  feedback: { page: 'FeedbackDialog', socket: false, render: ({ baseUrl, token }) => <FeedbackFrame apiBaseUrl={baseUrl} token={token} /> },
  'admin-feedback': {
    page: 'FeedbackAdmin',
    socket: false,
    render: ({ baseUrl }) => (
      <div className="preview">
        <FeedbackAdmin apiBaseUrl={baseUrl} token={MOCK_ADMIN_TOKEN} onForbidden={noop} />
      </div>
    ),
  },
};
