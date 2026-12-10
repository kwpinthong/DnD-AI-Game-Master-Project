// ISK-167: admin tab bar scrolls instead of squeezing on a phone; AI usage page in Panels (A2).
import type { AiUsageOverviewResponse, UsageTotals } from '@isekai/protocol';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AdminDashboard } from '../src/AdminDashboard.tsx';

const css = (f: string) => readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'src', f), 'utf8');
const totals = (t: Partial<UsageTotals> = {}): UsageTotals => ({
  calls: 0, okCalls: 0, failedCalls: 0, inputTokens: 0, cachedInputTokens: 0, cacheWriteTokens: 0, outputTokens: 0, costUsdMicros: 0, unpricedCalls: 0, ...t,
});
const GAME = { id: 'g-1', name: 'เมืองก่อนอุกกาบาต' };
const T = totals({ calls: 3, okCalls: 3, inputTokens: 2800, outputTokens: 650, costUsdMicros: 9665 });
const OVERVIEW: AiUsageOverviewResponse = {
  generatedAt: '2026-11-22T12:00:00.000Z',
  totals: T,
  byPurpose: [],
  failures: [],
  games: [{ game: GAME, totals: T, ceiling: { spentUsdMicros: 0, ceilingUsdMicros: 20_000_000, percent: 0, status: 'ok' }, lastCallAt: null }],
};
const EMPTY: AiUsageOverviewResponse = { ...OVERVIEW, totals: totals(), games: [] };
const NAV = ['การใช้ AI', 'เกมทั้งหมด', 'ข้อมูลเกม', 'คลังความรู้', 'คลังบทพูด NPC', 'ข้อความที่ถูกกดไม่ชอบ', 'ทบทวนสำนวน', 'ฟีดแบ็ก'];

function fakeServer(overview: () => Response) {
  const f = vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.endsWith('/api/admin/session')) return Response.json({ token: 'adm-1', expiresAt: '2099-01-01T00:00:00.000Z' });
    if (url.endsWith('/api/admin/ai-usage')) return overview();
    return Response.json({ code: 'not_found', message: 'no' }, { status: 404 });
  });
  vi.stubGlobal('fetch', f);
  return f;
}
async function signIn() {
  render(<AdminDashboard apiBaseUrl="" />);
  fireEvent.change(await screen.findByLabelText('admin code'), { target: { value: 'ถูก' } });
  fireEvent.click(screen.getByRole('button', { name: 'เข้า dashboard' }));
  await screen.findByRole('navigation', { name: 'ผู้ดูแล' });
}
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

describe('ISK-167', () => {
  it('ISK_167_C1_nav_no_shrink', async () => {
    windowWidth(390);
    fakeServer(() => Response.json(OVERVIEW));
    await signIn();
    const nav = screen.getByRole('navigation', { name: 'ผู้ดูแล' });
    expect(within(nav).getAllByRole('button').map((b) => b.textContent)).toEqual(NAV);
    expect(within(nav).getByRole('button', { name: 'การใช้ AI' }).getAttribute('aria-current')).toBe('page');
    const lib = css('library.css');
    expect(lib).toMatch(/\.admin__nav\s+button\s*\{[^}]*(flex-shrink:\s*0|flex:\s*none)/);
    expect(lib).toMatch(/\.admin__nav\s*\{[^}]*overflow-x:\s*auto/);
    expect(css('theme.css')).toMatch(/@media \(max-width: 767px\)\s*\{[^}]*min-width:\s*44px/);
  });

  it('ISK_167_C2_usage_panels', async () => {
    windowWidth(1366);
    fakeServer(() => Response.json(OVERVIEW));
    await signIn();
    fireEvent.click(await screen.findByRole('button', { name: 'รายละเอียด token' }));
    const table = await screen.findByRole('table', { name: 'ยอดรวมทุกเกม (ตาราง)' });
    within(table).getByText('2,800');
    const pTot = table.closest('section.panel');
    expect(pTot).not.toBeNull();
    const pGame = (await screen.findByRole('table', { name: 'รายเกม' })).closest('section.panel');
    expect(pGame).not.toBeNull();
    expect(pGame).not.toBe(pTot);
    screen.getByRole('region', { name: 'ยอดรวมทุกเกม' });
    screen.getByRole('heading', { name: 'การใช้ AI ทุกเกม' });
  });

  it('ISK_167_C3_usage_empty_error', async () => {
    windowWidth(1366);
    fakeServer(() => Response.json(EMPTY));
    await signIn();
    expect((await screen.findByText('ยังไม่มีการเรียก AI')).closest('section.panel')).not.toBeNull();
    cleanup();
    localStorage.clear();

    let first = true;
    const f = fakeServer(() => {
      if (first) {
        first = false;
        return Response.json({ code: 'boom', message: 'พัง' }, { status: 500 });
      }
      return Response.json(OVERVIEW);
    });
    await signIn();
    await screen.findByRole('alert');
    const count = () => f.mock.calls.filter(([u]) => String(u).endsWith('/api/admin/ai-usage')).length;
    const n = count();
    fireEvent.click(screen.getByRole('button', { name: 'ลองใหม่' }));
    await waitFor(() => expect(count()).toBe(n + 1));
  });

  it('ISK_167_C4_heading_gap', () => {
    const rule = /\.admin__nav\s*\{[^}]*margin-bottom:\s*var\(--space-[4-7]\)/;
    expect(css('library.css') + css('admin.css')).toMatch(rule);
  });
});
