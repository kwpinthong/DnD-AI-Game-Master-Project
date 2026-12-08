import type { AiUsageGameResponse, AiUsageOverviewResponse, UsageCeiling, UsageTotals } from '@isekai/protocol';
import { CONTRACT_FIXTURES } from '@isekai/protocol/contract';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ADMIN_TOKEN_KEY, AdminDashboard } from '../src/AdminDashboard.tsx';
import { ResponsiveTable } from '../src/ui/ResponsiveTable.tsx';

// ISK-148: admin shell + login + AI usage (table -> cards on a phone).

const totals = (t: Partial<UsageTotals> = {}): UsageTotals => ({
  calls: 0, okCalls: 0, failedCalls: 0, inputTokens: 0, cachedInputTokens: 0, cacheWriteTokens: 0, outputTokens: 0, costUsdMicros: 0, unpricedCalls: 0, ...t,
});
const ceiling: UsageCeiling = { spentUsdMicros: 0, ceilingUsdMicros: 20_000_000, percent: 0, status: 'ok' };
const GAME = { id: 'g-1', name: 'เมืองก่อนอุกกาบาต' };
const T = totals({ calls: 3, okCalls: 3, inputTokens: 2800, outputTokens: 650, costUsdMicros: 9665 });
const OVERVIEW: AiUsageOverviewResponse = {
  generatedAt: '2026-11-22T12:00:00.000Z',
  totals: T,
  byPurpose: [],
  failures: [],
  games: [{ game: GAME, totals: T, ceiling, lastCallAt: null }],
};
const DETAIL: AiUsageGameResponse = {
  generatedAt: '2026-11-22T12:00:00.000Z',
  game: GAME,
  ceiling,
  totals: T,
  byPurpose: [{ purpose: 'gm_adjudicate', totals: T }],
  byPeriod: [],
  byModel: [{ model: 'claude-sonnet-5-5', priced: true, totals: T }],
  failures: [],
  refusals: [
    { at: '2026-11-22T11:58:00.000Z', purpose: 'gm_adjudicate', stage: 'first', errors: [{ code: 'stamina_cost_mismatch', path: 'actions[0].staminaCost', message: 'general costs 3, got 99', got: '99' }], proposal: '{"a":1}' },
    { at: '2026-11-22T11:59:00.000Z', purpose: 'npc_dialogue', stage: 'repair', errors: [{ code: 'too_long', path: 'line', message: 'over 200', got: '240' }], proposal: '{"b":2}' },
  ],
};
const FORBIDDEN = { code: 'forbidden', message: 'หน้านี้สำหรับเจ้าของ server เท่านั้น' };

function fakeServer(opts: { overview?: () => Response; detail?: AiUsageGameResponse } = {}) {
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    if (url.endsWith('/api/admin/session')) {
      const { code } = JSON.parse(String(init?.body)) as { code: string };
      return code === 'right'
        ? Response.json({ token: 'adm-1', expiresAt: new Date(Date.now() + 3_600_000).toISOString() })
        : Response.json({ code: 'wrong_admin_code', message: 'admin code ไม่ถูกต้อง' }, { status: 403 });
    }
    if (url.endsWith('/api/admin/logout')) return new Response(null, { status: 204 });
    if (new Headers(init?.headers).get('authorization') !== 'Bearer adm-1') return Response.json(FORBIDDEN, { status: 403 });
    if (url.endsWith('/api/admin/ai-usage')) return opts.overview ? opts.overview() : Response.json(OVERVIEW);
    if (url.endsWith(`/api/admin/ai-usage/${GAME.id}`)) return Response.json(opts.detail ?? DETAIL);
    if (url.endsWith('/api/admin/games')) return Response.json(CONTRACT_FIXTURES.AdminGamesResponse[0]);
    return Response.json({ code: 'game_not_found', message: 'ไม่พบเกมนี้' }, { status: 404 });
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

async function signIn() {
  render(<AdminDashboard apiBaseUrl="" />);
  fireEvent.change(await screen.findByLabelText('admin code'), { target: { value: 'right' } });
  fireEvent.click(screen.getByRole('button', { name: 'เข้า dashboard' }));
  await screen.findByRole('heading', { name: 'การใช้ AI ทุกเกม' });
}

/** A window `width` px wide: answers `(max-width: Npx)` queries. */
function windowWidth(width: number) {
  vi.stubGlobal('matchMedia', (query: string) => {
    const max = /max-width:\s*(\d+)px/.exec(query);
    return { matches: Boolean(max) && width <= Number(max![1]), addEventListener() {}, removeEventListener() {} };
  });
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  localStorage.clear();
});

describe('ISK-148', () => {
  it('ISK-148_C1_login_form_in_panel', async () => {
    fakeServer();
    render(<AdminDashboard apiBaseUrl="" />);
    const panel = screen.getByRole('region', { name: 'ผู้ดูแลระบบ' });
    expect(panel.className).toContain('framed');
    const input = within(panel).getByLabelText('admin code') as HTMLInputElement;
    expect(input.type).toBe('password');
    fireEvent.change(input, { target: { value: 'wrong' } });
    fireEvent.click(within(panel).getByRole('button', { name: 'เข้า dashboard' }));
    const error = await screen.findByText('admin code ไม่ถูกต้อง');
    expect(error.getAttribute('role')).toBe('alert');
    expect(input.value).toBe('');
    // the message sits under the field, before the submit button
    expect(input.compareDocumentPosition(error) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('ISK-148_C2_shell_tabs_and_logout', async () => {
    fakeServer();
    await signIn();
    const nav = screen.getByRole('navigation', { name: 'ผู้ดูแล' });
    const names = ['การใช้ AI', 'เกม', 'Learning library', 'ข้อมูลเกม', 'ข้อความที่ถูก 👎', 'ทบทวนสำนวน', 'ฟีดแบ็ก'];
    expect(within(nav).getAllByRole('button').map((b) => b.textContent)).toEqual(names);
    expect(within(nav).getByRole('button', { name: 'การใช้ AI' }).getAttribute('aria-current')).toBe('page');
    fireEvent.click(within(nav).getByRole('button', { name: 'เกม' }));
    expect(within(nav).getByRole('button', { name: 'เกม' }).getAttribute('aria-current')).toBe('page');
    expect(within(nav).getByRole('button', { name: 'การใช้ AI' }).getAttribute('aria-current')).toBeNull();
    expect(await screen.findByRole('table', { name: 'รายการเกม' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'ออกจากระบบ' }));
    expect(screen.getByLabelText('admin code')).toBeTruthy();
    expect(localStorage.getItem(ADMIN_TOKEN_KEY)).toBeNull();
  });

  it('ISK-148_C3_401_back_to_login_with_message', async () => {
    let forbidden = false;
    fakeServer({ overview: () => (forbidden ? Response.json({ code: 'unauthorized', message: FORBIDDEN.message }, { status: 401 }) : Response.json(OVERVIEW)) });
    await signIn();
    forbidden = true;
    fireEvent.click(screen.getByRole('button', { name: 'เกม' }));
    fireEvent.click(screen.getByRole('button', { name: 'การใช้ AI' }));
    await waitFor(() => expect(screen.getByLabelText('admin code')).toBeTruthy());
    expect(screen.getByRole('alert').textContent).toBe(FORBIDDEN.message);
  });

  it('ISK-148_C4_responsive_table', () => {
    const columns = [
      { key: 'game', header: 'เกม', rowHeader: true },
      { key: 'calls', header: 'เรียก' },
    ];
    const rows = [1, 2, 3].map((i) => ({ game: `เกม ${i}`, calls: `${i}00` }));
    windowWidth(1366);
    const wide = render(<ResponsiveTable label="ต่อเกม" columns={columns} rows={rows} empty="ไม่มีแถว" />);
    const table = screen.getByRole('table', { name: 'ต่อเกม' });
    expect(table.querySelectorAll('tbody tr')).toHaveLength(3);
    wide.unmount();

    windowWidth(390);
    render(<ResponsiveTable label="ต่อเกม" columns={columns} rows={rows} empty="ไม่มีแถว" />);
    expect(screen.queryByRole('table')).toBeNull();
    const cards = within(screen.getByRole('list', { name: 'ต่อเกม' })).getAllByRole('listitem');
    expect(cards).toHaveLength(3);
    expect(within(cards[1]!).getByText('เรียก').nextElementSibling?.textContent).toBe('200');
    expect(within(cards[1]!).getByText('เกม').nextElementSibling?.textContent).toBe('เกม 2');
    cleanup();

    render(<ResponsiveTable label="ต่อเกม" columns={columns} rows={[]} empty="ไม่มีแถว" />);
    expect(screen.getByText('ไม่มีแถว').closest('.state--empty')).toBeTruthy();
  });

  it('ISK-148_C5_usage_states', async () => {
    // refused answers: every fixture row is shown
    fakeServer();
    await signIn();
    fireEvent.click(await screen.findByRole('button', { name: GAME.name }));
    const refused = await screen.findByRole('table', { name: 'คำตอบ AI ที่ถูกตีกลับ' });
    expect(within(refused).getAllByRole('row')).toHaveLength(3);
    expect(within(refused).getByText('too_long')).toBeTruthy();
    cleanup();
    localStorage.clear();

    // no call at all: an empty state
    fakeServer({ overview: () => Response.json({ ...OVERVIEW, totals: totals(), games: [] }) });
    await signIn();
    expect(screen.getByText('ยังไม่มีการเรียก AI').closest('.state--empty')).toBeTruthy();
    cleanup();
    localStorage.clear();

    // poll error: an error state, retry loads the numbers
    let broken = true;
    fakeServer({ overview: () => (broken ? new Response('oops', { status: 500 }) : Response.json(OVERVIEW)) });
    await signIn();
    const state = await screen.findByRole('alert');
    expect(state.className).toContain('state--error');
    broken = false;
    fireEvent.click(within(state).getByRole('button', { name: 'ลองใหม่' }));
    expect(await screen.findByRole('table', { name: 'รายเกม' })).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
  });
});
