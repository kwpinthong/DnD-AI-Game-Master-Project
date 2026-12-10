import type { AiUsageGameResponse, AiUsageOverviewResponse, UsageCeiling, UsageTotals } from '@isekai/protocol';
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
const EMPTY: AiUsageOverviewResponse = { ...OVERVIEW, totals: totals(), games: [] };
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
const FORBIDDEN_MESSAGE = 'หน้านี้สำหรับเจ้าของ server เท่านั้น';
const NAV = ['การใช้ AI', 'เกมทั้งหมด', 'ข้อมูลเกม', 'คลังความรู้', 'คลังบทพูด NPC', 'ข้อความที่ถูกกดไม่ชอบ', 'ทบทวนสำนวน', 'ฟีดแบ็ก'];

function fakeServer(opts: { overview?: () => Response; forbid?: () => boolean } = {}) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith('/api/admin/session')) {
        const body = JSON.parse(String(init?.body)) as { code: string };
        return body.code === 'ถูก'
          ? Response.json({ token: 'adm-1', expiresAt: '2099-01-01T00:00:00.000Z' })
          : Response.json({ code: 'wrong_admin_code', message: 'admin code ไม่ถูกต้อง' }, { status: 403 });
      }
      if (url.endsWith('/api/admin/logout')) return new Response(null, { status: 204 });
      if (opts.forbid?.()) return Response.json({ code: 'forbidden', message: FORBIDDEN_MESSAGE }, { status: 403 });
      if (url.endsWith('/api/admin/ai-usage')) return opts.overview ? opts.overview() : Response.json(OVERVIEW);
      if (url.endsWith(`/api/admin/ai-usage/${GAME.id}`)) return Response.json(DETAIL);
      if (url.endsWith('/api/admin/games')) return Response.json({ games: [] });
      return Response.json({ code: 'not_found', message: 'no' }, { status: 404 });
    }),
  );
}

async function signIn() {
  render(<AdminDashboard apiBaseUrl="" />);
  fireEvent.change(await screen.findByLabelText('admin code'), { target: { value: 'ถูก' } });
  fireEvent.click(screen.getByRole('button', { name: 'เข้า dashboard' }));
  await screen.findByRole('navigation', { name: 'ผู้ดูแล' });
}

/** A window `width` px wide: answers `(max-width: Npx)` queries. */
function windowWidth(width: number) {
  vi.stubGlobal('matchMedia', (query: string) => {
    const max = /max-width:\s*(\d+)px/.exec(query);
    return { matches: max ? width <= Number(max[1]) : false, media: query, addEventListener: () => {}, removeEventListener: () => {} };
  });
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  localStorage.clear();
});

describe('ISK-148', () => {
  it('ISK-148_C1_login_form_in_a_panel_wrong_code_clears_field', async () => {
    fakeServer();
    render(<AdminDashboard apiBaseUrl="" />);
    const field = (await screen.findByLabelText('admin code')) as HTMLInputElement;
    expect(field.type).toBe('password');
    expect(field.closest('.panel.framed')).not.toBeNull();
    fireEvent.change(field, { target: { value: 'ผิด' } });
    fireEvent.click(screen.getByRole('button', { name: 'เข้า dashboard' }));
    const message = await screen.findByText('admin code ไม่ถูกต้อง');
    expect(message.closest('form')).not.toBeNull();
    expect(field.value).toBe('');
  });

  it('ISK-148_C2_shell_nav_7_tabs_current_page_logout', async () => {
    fakeServer();
    await signIn();
    const nav = screen.getByRole('navigation', { name: 'ผู้ดูแล' });
    expect(within(nav).getAllByRole('button').map((b) => b.textContent)).toEqual(NAV);
    expect(within(nav).getByRole('button', { name: 'การใช้ AI' }).getAttribute('aria-current')).toBe('page');
    fireEvent.click(within(nav).getByRole('button', { name: 'เกมทั้งหมด' }));
    expect(within(nav).getByRole('button', { name: 'เกมทั้งหมด' }).getAttribute('aria-current')).toBe('page');
    expect(within(nav).getByRole('button', { name: 'การใช้ AI' }).getAttribute('aria-current')).toBeNull();
    await screen.findByRole('table', { name: 'รายการเกม' }).catch(() => screen.findByText('ยังไม่มีเกม'));
    fireEvent.click(screen.getByRole('button', { name: 'ออกจากระบบ' }));
    expect(await screen.findByLabelText('admin code')).toBeTruthy();
    expect(localStorage.getItem(ADMIN_TOKEN_KEY)).toBeNull();
  });

  it('ISK-148_C3_401_while_using_returns_to_login_with_the_message', async () => {
    let forbid = false;
    fakeServer({ forbid: () => forbid });
    await signIn();
    await screen.findByRole('table', { name: 'รายเกม' });
    forbid = true;
    fireEvent.click(screen.getByRole('button', { name: 'เกมทั้งหมด' }));
    expect(await screen.findByLabelText('admin code')).toBeTruthy();
    expect(screen.getByRole('alert').textContent).toBe(FORBIDDEN_MESSAGE);
  });

  it('ISK-148_C4_responsive_table_rows_cards_and_empty', () => {
    const columns = [{ key: 'a', header: 'ชื่อ', rowHeader: true }, { key: 'b', header: 'จำนวน' }];
    const rows = [1, 2, 3].map((i) => ({ a: `แถว${i}`, b: `${i * 10}` }));
    windowWidth(1366);
    const wide = render(<ResponsiveTable label="ทดสอบ" columns={columns} rows={rows} empty="ว่าง" />);
    expect(within(screen.getByRole('table', { name: 'ทดสอบ' }).querySelector('tbody')!).getAllByRole('row')).toHaveLength(3);
    wide.unmount();
    windowWidth(390);
    render(<ResponsiveTable label="ทดสอบ" columns={columns} rows={rows} empty="ว่าง" />);
    expect(screen.queryByRole('table')).toBeNull();
    const cards = screen.getAllByRole('listitem');
    expect(cards).toHaveLength(3);
    expect(within(cards[1]!).getByText('จำนวน')).toBeTruthy();
    expect(within(cards[1]!).getByText('20')).toBeTruthy();
    cleanup();
    render(<ResponsiveTable label="ทดสอบ" columns={columns} rows={[]} empty="ว่าง" />);
    expect(screen.getByText('ว่าง').closest('.state--empty')).not.toBeNull();
  });

  it('ISK-148_C5_usage_empty_poll_error_and_refusals', async () => {
    fakeServer({ overview: () => Response.json(EMPTY) });
    await signIn();
    expect((await screen.findByText('ยังไม่มีการเรียก AI')).closest('.state--empty')).not.toBeNull();
    cleanup();

    let failing = true;
    fakeServer({ overview: () => (failing ? Response.json({ code: 'boom', message: 'server พัง' }, { status: 500 }) : Response.json(OVERVIEW)) });
    localStorage.setItem(ADMIN_TOKEN_KEY, JSON.stringify({ token: 'adm-1', expiresAt: '2099-01-01T00:00:00.000Z' }));
    render(<AdminDashboard apiBaseUrl="" />);
    const alert = await screen.findByRole('alert');
    expect(alert.className).toContain('state--error');
    failing = false;
    fireEvent.click(within(alert).getByRole('button'));
    await screen.findByRole('table', { name: 'รายเกม' });
    cleanup();

    fakeServer();
    localStorage.setItem(ADMIN_TOKEN_KEY, JSON.stringify({ token: 'adm-1', expiresAt: '2099-01-01T00:00:00.000Z' }));
    render(<AdminDashboard apiBaseUrl="" />);
    fireEvent.click(await screen.findByRole('button', { name: GAME.name }));
    const table = await screen.findByRole('table', { name: 'คำตอบ AI ที่ถูกตีกลับ' });
    await waitFor(() => expect(within(table.querySelector('tbody')!).getAllByRole('row')).toHaveLength(2));
    for (const code of ['stamina_cost_mismatch', 'too_long', 'actions[0].staminaCost', '240']) expect(within(table).getByText(code)).toBeTruthy();
  });
});
