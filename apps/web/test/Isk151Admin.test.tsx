// ISK-151: the rest of the admin pages (A6): library delete, foldable style proposals, 👎 / style / eval panels.
import type { LearningLibraryResponse, StyleReviewResponse } from '@isekai/protocol';
import { CONTRACT_FIXTURES } from '@isekai/protocol/contract';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LearningLibrary } from '../src/LearningLibrary.tsx';
import { StyleEval } from '../src/StyleEval.tsx';
import { StylePanel } from '../src/StylePanel.tsx';
import { StyleReview } from '../src/StyleReview.tsx';
import { VoteReview } from '../src/VoteReview.tsx';

const FULL = CONTRACT_FIXTURES.LearningLibraryResponse[0] as LearningLibraryResponse;
const REVIEW = CONTRACT_FIXTURES.StyleReviewResponse[0] as StyleReviewResponse;
const noop = () => undefined;

type Handler = (path: string, method: string) => Response | undefined;
function serve(handler: Handler) {
  const calls: { method: string; path: string }[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const path = new URL(String(input), 'http://api').pathname;
      const method = init?.method ?? 'GET';
      calls.push({ method, path });
      return handler(path, method) ?? Response.json({ code: 'not_found', message: 'ไม่พบ' }, { status: 404 });
    }),
  );
  return calls;
}

describe('ISK-151 admin pages', () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('ISK-151_C1_library_delete: confirm first, one DELETE; a failed delete keeps the row and says why', async () => {
    let fail = false;
    const calls = serve((path, method) => {
      if (method === 'DELETE') return fail ? Response.json({ code: 'server_error', message: 'ลบไม่สำเร็จ' }, { status: 500 }) : Response.json({ entries: [], counts: FULL.counts });
      if (path === '/api/admin/learning') return Response.json(FULL);
      return undefined;
    });
    render(<LearningLibrary apiBaseUrl="http://api" token="t" onForbidden={noop} />);
    const text = FULL.entries[0]!.content;
    const row = () => screen.getByText(text).closest('article')!;
    await screen.findByText(text);

    fail = true;
    fireEvent.click(within(row()).getByRole('button', { name: 'ลบ' }));
    fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'ลบ' }));
    expect((await within(screen.getByRole('alertdialog')).findByRole('alert')).textContent).toBeTruthy();
    expect(screen.getByText(text)).toBeTruthy();

    fail = false;
    fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'ลบ' }));
    await waitFor(() => expect(screen.queryByText(text)).toBeNull());
    expect(calls.filter((c) => c.method === 'DELETE')).toHaveLength(2);
  });

  it('ISK-151_C2_style_review_fold: 5 folded cards; opening one shows it in full; bad JSON is an ErrorState', async () => {
    const base = REVIEW.proposals.find((p) => p.status === 'proposed')!;
    const five = { ...REVIEW, proposals: Array.from({ length: 5 }, (_, i) => ({ ...base, id: i + 1, reason: `เหตุผล ${i + 1}` })) };
    serve((path) => (path.startsWith('/api/admin/style-review') ? Response.json(five) : undefined));
    render(<StyleReview apiBaseUrl="http://api" token="t" onForbidden={noop} />);
    await screen.findByText('ข้อเสนอ');
    const folds = screen.getAllByRole('button', { expanded: false });
    expect(folds).toHaveLength(5);
    expect(screen.queryByText('เหตุผล 1')).toBeNull();

    fireEvent.click(folds[0]!);
    expect(folds[0]!.getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByText('เหตุผล 1')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('เนื้อหากฎ (JSON)'), { target: { value: '{ไม่ใช่ json' } });
    fireEvent.click(screen.getByRole('button', { name: 'อนุมัติ' }));
    expect(screen.getByRole('alert').className).toContain('state--error');
  });

  it('ISK-151_C3_panels: empty / error states; the three panels share the framed Panel', async () => {
    serve((path) => {
      if (path === '/api/admin/downvotes') return Response.json({ entries: [] });
      if (path === '/api/admin/style-flags') return Response.json(CONTRACT_FIXTURES.StyleFlagsResponse[0]);
      if (path === '/api/admin/style-settings') return Response.json(CONTRACT_FIXTURES.StyleSettingsResponse[0]);
      if (path === '/api/admin/style-eval') return Response.json(CONTRACT_FIXTURES.StyleEvalResponse[0]);
      return undefined;
    });
    const framed = (c: HTMLElement) => c.querySelector('section.panel.framed');
    const vote = render(<VoteReview apiBaseUrl="http://api" token="t" onForbidden={noop} />);
    await vote.findByText('ยังไม่มีข้อความที่ถูก 👎');
    expect(vote.container.querySelector('.state--empty')).toBeTruthy();
    const panel = render(<StylePanel apiBaseUrl="http://api" token="t" onForbidden={noop} />);
    const evalView = render(<StyleEval apiBaseUrl="http://api" token="t" onForbidden={noop} />);
    for (const view of [vote, panel, evalView]) expect(framed(view.container)!.classList.contains('admin-panel')).toBe(true);
    cleanup();

    serve(() => undefined);
    render(<VoteReview apiBaseUrl="http://api" token="t" onForbidden={noop} />);
    expect((await screen.findByRole('alert')).className).toContain('state--error');
  });
});
