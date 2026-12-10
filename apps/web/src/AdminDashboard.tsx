import type { AiUsageGameResponse, AiUsageOverviewResponse, GmRefusal, UsageCeiling, UsageFailure, UsageTotals } from '@isekai/protocol';
import { PHASES as PERIODS } from '@isekai/protocol';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { fetchGameUsage, fetchUsageOverview, postAdminLogout, postAdminSession } from './admin-api.ts';
import { AdminGames } from './AdminGames.tsx';
import { FeedbackAdmin } from './FeedbackAdmin.tsx';
import { GameDataEditor } from './GameDataEditor.tsx';
import { LearningLibrary } from './LearningLibrary.tsx';
import { NpcLibrary } from './NpcLibrary.tsx';
import { VoteReview } from './VoteReview.tsx';
import { StylePanel } from './StylePanel.tsx';
import { StyleReview } from './StyleReview.tsx';
import { StyleEval } from './StyleEval.tsx';
import { AdminShell, type AdminPage } from './AdminShell.tsx';
import { Button } from './ui/Button.tsx';
import { EmptyState, ErrorState, Panel } from './ui/parts.tsx';
import { ResponsiveTable } from './ui/ResponsiveTable.tsx';
import { adminShellText, libraryText, npcLibraryText } from './ui/strings.ts';

/**
 * The server owner's AI usage dashboard at <web>/admin (GEN-061, Q-058). Numbers and purposes only:
 * the server never sends narration, names, karma or actions here.
 */

/** Refresh period while the page is open (C7: new calls show within 30 s). */
export const USAGE_POLL_MS = 10_000;
/**
 * localStorage key of the admin session JSON {token, expiresAt} (ISK-116): it lasts 12 hours on the server, so
 * closing the tab keeps it. An expired or malformed value is removed and the code form shows.
 */
export const ADMIN_TOKEN_KEY = 'isekai.adminToken';

function loadAdminToken(): { token: string; expiresAt: string } | null {
  try {
    const raw = localStorage.getItem(ADMIN_TOKEN_KEY);
    if (raw === null) return null;
    try {
      const saved = JSON.parse(raw) as { token?: unknown; expiresAt?: unknown } | null;
      if (typeof saved?.token === 'string' && saved.token && typeof saved.expiresAt === 'string' && Date.parse(saved.expiresAt) > Date.now()) {
        return { token: saved.token, expiresAt: saved.expiresAt };
      }
    } catch {
      // not JSON: dropped below
    }
    localStorage.removeItem(ADMIN_TOKEN_KEY);
    return null;
  } catch {
    return null;
  }
}

function saveAdminToken(session: { token: string; expiresAt: string } | null) {
  try {
    if (session === null) localStorage.removeItem(ADMIN_TOKEN_KEY);
    else localStorage.setItem(ADMIN_TOKEN_KEY, JSON.stringify(session));
  } catch {
    // storage blocked: the token lasts only this page
  }
}

const PURPOSE_LABEL: Record<string, string> = {
  gm_adjudicate: 'ตัดสินผล (resolve phase)',
  gm_repair: 'ซ่อมคำตอบ (repair)',
  narrate_place: 'เล่าเรื่องสถานที่',
  narrate_player: 'เล่าเรื่องผู้เล่น',
  npc_dialogue: 'บทพูด NPC',
  summarize_day: 'สรุปความจำรายวัน',
  summarize_journal: 'สรุปบันทึก',
  finale: 'ฉากจบ (finale)',
  character_analyze: 'loot ตอนสร้างตัวละคร',
  style_review: 'ทบทวนสำนวน (ทั้ง server)',
  learning_extract: 'สกัดตำนาน + feedback หลังจบเกม',
};

const FAILURE_LABEL: Record<string, string> = {
  timeout: 'หมดเวลา (timeout)',
  refusal: 'AI ปฏิเสธ (refusal)',
  invalid_json: 'JSON ผิด (invalid_json)',
  schema_mismatch: 'JSON ไม่ตรง schema (schema_mismatch)',
  max_tokens: 'คำตอบยาวเกิน (max_tokens)',
  rate_limited: 'ติด rate limit (rate_limited)',
  provider_error: 'provider ผิดพลาด (provider_error)',
  aborted: 'ยกเลิก (aborted)',
};

const n = (value: number) => value.toLocaleString('en-US');
const usd = (micros: number) => `$${(micros / 1_000_000).toFixed(4)}`;

/** Cost of a group: unknown (not $0) when its calls used a model with no price (C8). */
function costText(t: UsageTotals): string {
  if (t.unpricedCalls === 0) return usd(t.costUsdMicros);
  if (t.unpricedCalls === t.calls) return 'ไม่ทราบราคา';
  return `${usd(t.costUsdMicros)} + ไม่ทราบราคา (${t.unpricedCalls} call)`;
}

function ceilingText(c: UsageCeiling): string {
  if (c.status === 'reached') return `ถึงเพดาน (${c.percent}%)`;
  if (c.status === 'warning') return `${c.percent}% ใกล้เพดาน`;
  return `${c.percent}%`;
}

type View =
  | { state: 'login'; message?: string }
  | { state: 'dashboard'; token: string; expiresAt?: string };

/** `signedInAs` = a token already in hand (the dev gallery); otherwise the stored session decides. */
export function AdminDashboard({ apiBaseUrl, signedInAs }: { apiBaseUrl: string; signedInAs?: string }) {
  const [view, setView] = useState<View>(() => {
    if (signedInAs) return { state: 'dashboard', token: signedInAs };
    const saved = loadAdminToken();
    return saved ? { state: 'dashboard', ...saved } : { state: 'login' };
  });

  const [page, setPage] = useState<AdminPage>('usage');
  const [libraryTab, setLibraryTab] = useState<'entries' | 'npc'>('entries');

  function signedIn(session: { token: string; expiresAt: string }) {
    saveAdminToken(session);
    setView({ state: 'dashboard', ...session });
  }

  function signedOut(message?: string) {
    saveAdminToken(null);
    setView({ state: 'login', ...(message ? { message } : {}) });
  }

  if (view.state === 'login') {
    return (
      <main className="admin">
        <AdminLogin apiBaseUrl={apiBaseUrl} onSignedIn={signedIn} {...(view.message ? { notice: view.message } : {})} />
      </main>
    );
  }
  return (
    <AdminShell
      page={page}
      libraryTab={libraryTab}
      expiresAt={view.expiresAt}
      onPage={(p, tab) => {
        setPage(p);
        if (tab) setLibraryTab(tab);
      }}
      onLogout={() => {
        void postAdminLogout(apiBaseUrl, view.token);
        signedOut();
      }}
    >
      {/* GEN-091: every page sits behind the same admin code (Q-168). */}
      <>
          {page === 'usage' ? (
            <Dashboard apiBaseUrl={apiBaseUrl} token={view.token} onForbidden={signedOut} />
          ) : page === 'games' ? (
            <section aria-label={libraryText.adminNav.games}>
              <h2>{libraryText.adminNav.games}</h2>
              <AdminGames apiBaseUrl={apiBaseUrl} token={view.token} onForbidden={signedOut} />
            </section>
          ) : page === 'library' ? (
            <section aria-label={libraryText.title}>
              <h2>{libraryText.title}</h2>
              {/* GEN-084 / Q-322: the NPC example library (GEN-151) is the page's second tab, picked in the left menu (ISK-172). */}
              {libraryTab === 'entries' ? (
                <LearningLibrary apiBaseUrl={apiBaseUrl} token={view.token} onForbidden={signedOut} />
              ) : (
                <>
                  <h3>{npcLibraryText.title}</h3>
                  <NpcLibrary apiBaseUrl={apiBaseUrl} token={view.token} onForbidden={signedOut} />
                </>
              )}
            </section>
          ) : page === 'votes' ? (
            <section aria-label={libraryText.adminNav.votes}>
              <h2>{libraryText.adminNav.votes}</h2>
              <VoteReview apiBaseUrl={apiBaseUrl} token={view.token} onForbidden={signedOut} />
              <StylePanel apiBaseUrl={apiBaseUrl} token={view.token} onForbidden={signedOut} />
              {/* GEN-167: the fixed eval set, previous round vs this round. */}
              <StyleEval apiBaseUrl={apiBaseUrl} token={view.token} onForbidden={signedOut} />
            </section>
          ) : page === 'feedback' ? (
            <section aria-label={libraryText.adminNav.feedback}>
              <h2>{libraryText.adminNav.feedback}</h2>
              <FeedbackAdmin apiBaseUrl={apiBaseUrl} token={view.token} onForbidden={signedOut} />
            </section>
          ) : page === 'style' ? (
            <section aria-label={libraryText.adminNav.style}>
              <h2>{libraryText.adminNav.style}</h2>
              <StyleReview apiBaseUrl={apiBaseUrl} token={view.token} onForbidden={signedOut} />
            </section>
          ) : (
            <section aria-label={libraryText.adminNav.data}>
              <h2>{libraryText.adminNav.data}</h2>
              <GameDataEditor apiBaseUrl={apiBaseUrl} token={view.token} onForbidden={signedOut} />
            </section>
          )}
      </>
    </AdminShell>
  );
}

export function AdminLogin({ apiBaseUrl, onSignedIn, notice }: { apiBaseUrl: string; onSignedIn: (session: { token: string; expiresAt: string }) => void; notice?: string }) {
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | undefined>(notice);
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    const result = await postAdminSession(apiBaseUrl, code);
    setBusy(false);
    setCode(''); // the code never stays in the page after it was sent
    if (result.kind === 'ok') onSignedIn(result.data);
    else setError(result.message);
  }

  const t = adminShellText.login;
  return (
    <div className="admin-login">
      <Panel title={t.title} variant="framed" className="admin-login__panel">
        <form onSubmit={submit} className="admin-login__form">
          <h1 className="admin-login__title">{t.title}</h1>
          <p>{t.intro}</p>
          <label>
            {t.code}
            <input type="password" autoComplete="off" value={code} onChange={(e) => setCode(e.target.value)} aria-invalid={error ? true : undefined} />
          </label>
          {error && <p role="alert" className="admin-login__error">{error}</p>}
          <Button type="submit" variant="primary" disabled={busy}>
            {t.submit}
          </Button>
          <p className="admin-login__hint">{t.lasts}</p>
        </form>
      </Panel>
    </div>
  );
}

function Dashboard({
  apiBaseUrl,
  token,
  onForbidden,
}: {
  apiBaseUrl: string;
  token: string;
  onForbidden: (message: string) => void;
}) {
  const [attempt, setAttempt] = useState(0);
  const [overview, setOverview] = useState<AiUsageOverviewResponse>();
  const [selected, setSelected] = useState<string>();
  const [detail, setDetail] = useState<AiUsageGameResponse>();
  const [error, setError] = useState<string>();
  const selectedRef = useRef(selected);
  selectedRef.current = selected;
  const onForbiddenRef = useRef(onForbidden);
  onForbiddenRef.current = onForbidden;

  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    async function refresh() {
      const gameId = selectedRef.current;
      const [all, one] = await Promise.all([
        fetchUsageOverview(apiBaseUrl, token),
        gameId ? fetchGameUsage(apiBaseUrl, token, gameId) : Promise.resolve(undefined),
      ]);
      if (cancelled) return;
      const forbidden = [all, one].find((r) => r?.kind === 'forbidden');
      if (forbidden && forbidden.kind === 'forbidden') return onForbiddenRef.current(forbidden.message);
      if (all.kind === 'ok') setOverview(all.data);
      if (one?.kind === 'ok' && selectedRef.current === gameId) setDetail(one.data);
      const failed = [all, one].find((r) => r?.kind === 'error');
      setError(failed && failed.kind === 'error' ? failed.message : undefined);
      timer = setTimeout(refresh, USAGE_POLL_MS);
    }

    void refresh();
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
    // `selected` restarts the loop so a newly opened game loads at once.
  }, [apiBaseUrl, token, selected, attempt]);

  return (
    <>
      <h2>การใช้ AI ทุกเกม</h2>
      {error && overview !== undefined && <p role="status">{error}</p>}
      {overview === undefined ? (
        error ? <ErrorState message={error} onRetry={() => { setError(undefined); setAttempt((a) => a + 1); }} /> : <p>กำลังโหลด…</p>
      ) : (
        <>
          <Panel title="ยอดรวมทุกเกม" audience="private">
            {overview.totals.calls === 0 ? <EmptyState title="ยังไม่มีการเรียก AI" /> : <UsageSummary totals={overview.totals} />}
            <p>อัปเดตล่าสุด {new Date(overview.generatedAt).toLocaleTimeString('th-TH', { hour12: false })} (อัปเดตเองทุก {USAGE_POLL_MS / 1000} วินาที)</p>
          </Panel>
          <div className="admin-usage__pair">
          <Panel title="ต่อเกม" audience="private">
          <h3>ต่อเกม</h3>
          <ResponsiveTable
            label="รายเกม"
            empty="ยังไม่มีเกม"
            columns={[
              { key: 'game', header: 'เกม' },
              { key: 'calls', header: 'call' },
              { key: 'in', header: 'input' },
              { key: 'out', header: 'output' },
              { key: 'cost', header: 'ค่าใช้จ่ายประมาณ' },
              { key: 'ceiling', header: 'เพดานเดือนนี้' },
            ]}
            rows={overview.games.map(({ game, totals, ceiling }) => ({
              game: (
                <button
                  type="button"
                  className="agames__name"
                  onClick={() => {
                    setDetail(undefined);
                    setSelected(game.id);
                  }}
                >
                  {game.name ?? `เกมที่ลบแล้ว (${game.id})`}
                </button>
              ),
              calls: n(totals.calls),
              in: n(totals.inputTokens),
              out: n(totals.outputTokens),
              cost: totals.calls === 0 ? '–' : costText(totals),
              ceiling: ceilingText(ceiling),
            }))}
          />
          </Panel>
          <Panel title="การเรียกที่ล้มเหลว" audience="private">
            <h3>การเรียกที่ล้มเหลว</h3>
            <ResponsiveTable
              label="ชนิดที่ล้มเหลว"
              empty="ยังไม่มีการเรียกที่ล้มเหลว"
              columns={[
                { key: 'kind', header: 'ชนิด', rowHeader: true },
                { key: 'count', header: 'จำนวน' },
              ]}
              rows={overview.failures.map((f) => ({ kind: FAILURE_LABEL[f.kind] ?? f.kind, count: n(f.count) }))}
            />
          </Panel>
          </div>
        </>
      )}
      {selected && detail && <GameUsage usage={detail} onClose={() => setSelected(undefined)} />}
    </>
  );
}

function GameUsage({ usage, onClose }: { usage: AiUsageGameResponse; onClose: () => void }) {
  const name = usage.game.name ?? `เกมที่ลบแล้ว (${usage.game.id})`;
  return (
    <section aria-label={`เกม ${name}`}>
      <h3>{name}</h3>
      <button type="button" onClick={onClose}>
        ปิด
      </button>
      <Ceiling ceiling={usage.ceiling} />
      {usage.totals.calls === 0 ? (
        <p>เกมนี้ยังไม่มีการเรียก AI</p>
      ) : (
        <>
          <TotalsTable label="ยอดรวม" totals={usage.totals} />
          <GroupTable
            label="แยกตาม purpose"
            head="purpose"
            rows={usage.byPurpose.map((p) => ({ key: p.purpose, name: PURPOSE_LABEL[p.purpose] ?? p.purpose, totals: p.totals }))}
          />
          <PeriodGrid usage={usage} />
          <GroupTable
            label="แยกตาม model"
            head="model"
            rows={usage.byModel.map((m) => ({ key: m.model, name: m.model, totals: m.totals, unpriced: !m.priced }))}
          />
          {usage.failures.length > 0 && <Failures failures={usage.failures} />}
          {usage.refusals.length > 0 && <Refusals refusals={usage.refusals} />}
        </>
      )}
    </section>
  );
}

function Ceiling({ ceiling }: { ceiling: UsageCeiling }) {
  return (
    <div>
      <p>
        เพดานเดือนนี้: {usd(ceiling.spentUsdMicros)} / {usd(ceiling.ceilingUsdMicros)}{' '}
        <progress value={Math.min(ceiling.percent, 100)} max={100} aria-label="ใช้ไปของเพดาน" style={{ width: '12rem' }} />
      </p>
      {ceiling.status === 'warning' && <p role="alert">เตือน: ใช้ไปแล้ว {ceiling.percent}% ของเพดานเดือนนี้</p>}
      {ceiling.status === 'reached' && (
        <p role="alert">AI GM หยุดเพราะถึงเพดานแล้ว ({ceiling.percent}%) จะเรียกได้อีกเมื่อขึ้นเดือนใหม่ หรือเมื่อปรับ AI_GAME_MONTHLY_USD</p>
      )}
    </div>
  );
}

/** A2: one summary line; the token numbers sit behind a button (rendered only when open). */
function UsageSummary({ totals }: { totals: UsageTotals }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <p className="admin-usage__bar">{`เรียก AI ${n(totals.calls)} ครั้ง · สำเร็จ ${n(totals.okCalls)} · ล้มเหลว ${n(totals.failedCalls)} · ค่าใช้จ่าย ${costText(totals)}`}</p>
      <Button aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        รายละเอียด token
      </Button>
      {open && <TotalsTable label="ยอดรวมทุกเกม (ตาราง)" totals={totals} tokensOnly />}
    </>
  );
}

function TotalsTable({ label, totals, tokensOnly }: { label: string; totals: UsageTotals; tokensOnly?: boolean }) {
  const rows: [string, string][] = [
    ['call ทั้งหมด', n(totals.calls)],
    ['สำเร็จ', n(totals.okCalls)],
    ['ล้มเหลว', n(totals.failedCalls)],
    ['input', n(totals.inputTokens)],
    ['cached', n(totals.cachedInputTokens)],
    ['cache write', n(totals.cacheWriteTokens)],
    ['output', n(totals.outputTokens)],
    ['ค่าใช้จ่ายประมาณ', costText(totals)],
  ].slice(tokensOnly ? 3 : 0, tokensOnly ? 7 : undefined) as [string, string][];
  return (
    <table aria-label={label}>
      <tbody>
        {rows.map(([name, value]) => (
          <tr key={name}>
            <th scope="row">{name}</th>
            <td>{value}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function GroupTable({
  label,
  head,
  rows,
}: {
  label: string;
  head: string;
  rows: { key: string; name: string; totals: UsageTotals; unpriced?: boolean }[];
}) {
  return (
    <table aria-label={label}>
      <thead>
        <tr>
          <th>{head}</th>
          <th>call</th>
          <th>input</th>
          <th>cached</th>
          <th>output</th>
          <th>ค่าใช้จ่ายประมาณ</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.key}>
            <th scope="row">{r.name}</th>
            <td>{n(r.totals.calls)}</td>
            <td>{n(r.totals.inputTokens)}</td>
            <td>{n(r.totals.cachedInputTokens)}</td>
            <td>{n(r.totals.outputTokens)}</td>
            <td>{r.unpriced ? 'ไม่ทราบราคา' : costText(r.totals)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function PeriodGrid({ usage }: { usage: AiUsageGameResponse }) {
  const days = [...new Set(usage.byPeriod.map((p) => p.day).filter((d): d is number => d !== null))].sort((a, b) => a - b);
  const cell = (day: number | null, phase: string | null) => usage.byPeriod.find((p) => p.day === day && p.phase === phase)?.totals;
  const outside = usage.byPeriod.filter((p) => p.day === null || p.phase === null);
  const text = (t: UsageTotals | undefined) => (t ? `in ${n(t.inputTokens)} / out ${n(t.outputTokens)} (${t.calls} call)` : '–');

  return (
    <table aria-label="แยกตามวันและช่วงเวลา">
      <thead>
        <tr>
          <th>วัน</th>
          {PERIODS.map((p) => (
            <th key={p}>{p}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {days.map((day) => (
          <tr key={day}>
            <th scope="row">วัน {day}</th>
            {PERIODS.map((phase) => (
              <td key={phase} data-testid={`period-${day}-${phase}`}>
                {text(cell(day, phase))}
              </td>
            ))}
          </tr>
        ))}
        {outside.map((p) => (
          <tr key={`${p.day}-${p.phase}`}>
            <th scope="row">{p.day === null ? 'นอกวันเล่น (เช่น loot ตอนสร้างตัวละคร)' : `วัน ${p.day} ไม่ระบุช่วง`}</th>
            <td colSpan={PERIODS.length} data-testid={`period-${p.day ?? 'none'}-${p.phase ?? 'none'}`}>
              {text(p.totals)}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Failures({ failures }: { failures: UsageFailure[] }) {
  return (
    <table aria-label="call ที่ล้มเหลว">
      <thead>
        <tr>
          <th>สาเหตุ</th>
          <th>จำนวน</th>
        </tr>
      </thead>
      <tbody>
        {failures.map((f) => (
          <tr key={f.kind}>
            <th scope="row">{FAILURE_LABEL[f.kind] ?? f.kind}</th>
            <td>{n(f.count)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** GEN-199: answers the server refused before the repair (tokens only, text cut short by the server). */
function Refusals({ refusals }: { refusals: GmRefusal[] }) {
  return (
    <>
      <ResponsiveTable
        label="คำตอบ AI ที่ถูกตีกลับ"
        empty="ไม่มีคำตอบที่ถูกตีกลับ"
        columns={[
          { key: 'purpose', header: 'purpose', rowHeader: true },
          { key: 'stage', header: 'รอบ' },
          { key: 'code', header: 'code' },
          { key: 'path', header: 'path' },
          { key: 'got', header: 'AI ตอบ' },
          { key: 'message', header: 'ที่คาด (ข้อความ server)' },
        ]}
        rows={refusals.flatMap((r) =>
          r.errors.map((e) => ({
            purpose: PURPOSE_LABEL[r.purpose] ?? r.purpose,
            stage: r.stage === 'first' ? 'ครั้งแรก' : 'หลัง repair',
            code: e.code,
            path: e.path,
            got: e.got,
            message: e.message,
          })),
        )}
      />
      {refusals.map((r, i) => (
        <details key={i}>
          <summary>
            คำตอบเต็ม {PURPOSE_LABEL[r.purpose] ?? r.purpose} {new Date(r.at).toLocaleString('th-TH', { hour12: false })}
          </summary>
          <pre style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{r.proposal}</pre>
        </details>
      ))}
    </>
  );
}
