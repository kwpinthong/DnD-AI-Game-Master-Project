// ISK-184: คลังความรู้ คลังบทพูด ข้อความไม่ชอบ สำนวน ฟีดแบ็ก ตาม A6
import { CONTRACT_FIXTURES } from '@isekai/protocol/contract';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ADMIN_TOKEN_KEY, AdminDashboard } from '../src/AdminDashboard.tsx';
import { FeedbackAdmin } from '../src/FeedbackAdmin.tsx';
import { installMock, mockBaseUrl } from '../src/mock/install.ts';
import { NpcLibrary } from '../src/NpcLibrary.tsx';
import { StyleEval } from '../src/StyleEval.tsx';
import { StylePanel } from '../src/StylePanel.tsx';
import { StyleReview } from '../src/StyleReview.tsx';
import { VoteReview } from '../src/VoteReview.tsx';

let uninstall: () => void;
let cell = 0;
const ENTRY = 'ผู้เล่นยื่นเหรียญให้ทหารยาม → ปานกลาง สำเร็จ';
const DEL = `ลบ ${ENTRY}`;

beforeEach(() => {
  uninstall = installMock({ timeScale: 0.01, latencyMs: 0 });
  localStorage.setItem(ADMIN_TOKEN_KEY, JSON.stringify({ token: 'adm1n', expiresAt: new Date(Date.now() + 3600_000).toISOString() }));
});
afterEach(() => {
  cleanup();
  uninstall();
  vi.unstubAllGlobals();
  localStorage.clear();
});

async function openLibrary(scenario: string) {
  const view = render(<AdminDashboard apiBaseUrl={mockBaseUrl(scenario, `k${++cell}`)} />);
  fireEvent.click(await screen.findByRole('button', { name: 'คลังความรู้' }));
  return view;
}

describe('ISK-184', () => {
  it('ISK-184_C1_library_rows', async () => {
    const { container } = await openLibrary('normal');
    const region = within(await screen.findByRole('region', { name: 'เกมต้นทาง คืนจันทราโลหิต' }));
    expect(screen.getByRole('heading', { name: 'คลังความรู้' })).toBeTruthy();
    expect(document.body.textContent).not.toContain('Learning library');
    expect(container.querySelector('.framed')).toBeNull();
    const del = region.getByRole('button', { name: DEL });
    expect(del.closest('li')).not.toBeNull();
    expect(del.textContent).not.toContain('ลบ');
  });

  it.each(['normal', 'library-delete-error'])('ISK-184_C2_delete_%s', async (scenario) => {
    await openLibrary(scenario);
    fireEvent.click(await screen.findByRole('button', { name: DEL }));
    fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'ลบ' }));
    if (scenario === 'normal') {
      await waitFor(() => expect(screen.queryByText(ENTRY)).toBeNull());
    } else {
      expect(await within(screen.getByRole('alertdialog')).findByText('ลบไม่สำเร็จ ไม่พบความรู้นี้')).toBeTruthy();
      expect(screen.getByRole('alertdialog')).toBeTruthy();
      expect(screen.getByText(ENTRY)).toBeTruthy();
    }
  });

  it('ISK-184_C3_filter_chips', async () => {
    await openLibrary('normal');
    const all = await screen.findByRole('button', { name: 'ทั้งหมด 5' });
    expect(all.classList.contains('chip')).toBe(true);
    expect(all.getAttribute('aria-pressed')).toBe('true');
    const lore = screen.getByRole('button', { name: 'ตำนานโลก 1' });
    fireEvent.click(lore);
    expect(lore.getAttribute('aria-pressed')).toBe('true');
    expect(screen.getAllByRole('listitem').filter((li) => li.classList.contains('lib-entry'))).toHaveLength(1);
  });

  it('ISK-184_C4_vote_segmented', async () => {
    const LIST = CONTRACT_FIXTURES.AdminDownvotesResponse[0]!;
    vi.stubGlobal('fetch', vi.fn(async () => Response.json(LIST)));
    render(<VoteReview apiBaseUrl="http://api" token="adm" onForbidden={() => {}} />);
    const fixed = 'ข้าไม่ไว้ใจเจ้าหรอกนะ เจ้าหนู';
    const open = 'ฝนตกหนักจน';
    await screen.findByText(fixed);
    expect(screen.getByRole('button', { name: 'ทั้งหมด' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByText(new RegExp(open))).toBeTruthy();
    for (const e of LIST.entries) expect(screen.getByText(e.text).closest('li')!.textContent).toContain(`👎 ${e.down}`);
    fireEvent.click(screen.getByRole('button', { name: 'ยังไม่แก้' }));
    expect(screen.queryByText(fixed)).toBeNull();
    expect(screen.getByText(new RegExp(open))).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'แก้แล้ว' }));
    expect(screen.getByText(fixed)).toBeTruthy();
    expect(screen.queryByText(new RegExp(open))).toBeNull();
  });

  it('ISK-184_C5_no_frame', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const p = new URL(String(input)).pathname;
        const F = CONTRACT_FIXTURES;
        const map: Record<string, unknown> = {
          '/api/admin/npc-library': F.NpcLibraryResponse[0],
          '/api/admin/style-review': F.StyleReviewResponse[0],
          '/api/admin/style-flags': F.StyleFlagsResponse[0],
          '/api/admin/style-settings': F.StyleSettingsResponse[0],
          '/api/admin/style-eval': F.StyleEvalResponse[0],
          '/api/admin/feedback': F.AdminFeedbackResponse[0],
        };
        return p in map ? Response.json(map[p]) : Response.json({ code: 'not_found', message: 'x' }, { status: 404 });
      }),
    );
    const noop = () => {};
    const views = [
      render(<NpcLibrary apiBaseUrl="http://api" token="t" onForbidden={noop} />),
      render(<StyleReview apiBaseUrl="http://api" token="t" onForbidden={noop} />),
      render(<StyleEval apiBaseUrl="http://api" token="t" onForbidden={noop} />),
      render(<StylePanel apiBaseUrl="http://api" token="t" onForbidden={noop} />),
      render(<FeedbackAdmin apiBaseUrl="http://api" token="t" onForbidden={noop} />),
    ];
    await waitFor(() => expect(views[1]!.container.querySelector('.panel')).not.toBeNull());
    for (const v of views) {
      await waitFor(() => expect(v.container.querySelector('.panel')).not.toBeNull());
      expect(v.container.querySelector('.framed')).toBeNull();
    }
  });

  it('ISK-184_C6_empty', async () => {
    await openLibrary('library-empty');
    expect(await screen.findByText('ยังไม่มีความรู้ใน library')).toBeTruthy();
    cleanup();
    render(<AdminDashboard apiBaseUrl={mockBaseUrl('style-review-empty', `k${++cell}`)} />);
    fireEvent.click(await screen.findByRole('button', { name: 'ทบทวนสำนวน' }));
    expect((await screen.findAllByText('ยังไม่มีข้อเสนอ')).length).toBeGreaterThan(0);
  });
});
