// ISK-144: the game-closed modal (mockup P3/M2) and the end page (P4): Banner ending, rating badge, closedEarly.
import { GameLogResponse, type GameRatingView } from '@isekai/protocol';
import { CONTRACT_FIXTURES } from '@isekai/protocol/contract';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { GameClosedModal } from '../src/GameClosed.tsx';
import { GameLog } from '../src/GameHistory.tsx';

const ENDED = GameLogResponse.parse(CONTRACT_FIXTURES.GameLogResponse[1]);
const CLOSED = GameLogResponse.parse(CONTRACT_FIXTURES.GameLogResponse.find((l) => l.game.closedEarly)!);
const NOT_RATED: GameRatingView = CONTRACT_FIXTURES.GameRatingResponse[1]!.rating;

/** GET rating gives NOT_RATED; PUT stores the score and answers it as `mine`. */
function ratingServer() {
  let rating = NOT_RATED;
  const puts: unknown[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      if (init?.method === 'PUT') {
        const body = JSON.parse(String(init.body)) as { score: number; comment?: string };
        puts.push(body);
        rating = { ...rating, mine: { score: body.score, comment: body.comment ?? '' }, raters: 1, average: body.score };
      }
      return Response.json({ rating });
    }),
  );
  return puts;
}

const page = (log = ENDED) => render(<GameLog log={log} apiBaseUrl="http://api" token="tok" onBack={() => {}} />);

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('ISK-144', () => {
  it('ISK-144_C1_game_closed_modal', () => {
    const onSummary = vi.fn();
    const onHome = vi.fn();
    const { rerender } = render(<GameClosedModal closed={{ reason: 'ทดสอบ', hasSummary: true }} onSummary={onSummary} onHome={onHome} />);
    const dialog = screen.getByRole('alertdialog');
    expect(within(dialog).getByText(/ทดสอบ/)).toBeTruthy();
    fireEvent.keyDown(dialog, { key: 'Escape' });
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.getByRole('alertdialog')).toBeTruthy();
    expect(within(dialog).queryByRole('button', { name: /ปิด|close/i })).toBeNull();
    fireEvent.click(within(dialog).getByRole('button', { name: 'ไปหน้าสรุป' }));
    expect(onSummary).toHaveBeenCalledTimes(1);

    rerender(<GameClosedModal closed={{ reason: null, hasSummary: false }} onSummary={onSummary} onHome={onHome} />);
    const bare = screen.getByRole('alertdialog');
    expect(bare.textContent).not.toContain('เหตุผล');
    expect(bare.querySelector('p')).toBeNull();
    fireEvent.click(within(bare).getByRole('button', { name: 'กลับหน้าแรก' }));
    expect(onHome).toHaveBeenCalledTimes(1);
  });

  it('ISK-144_C2_ending_banner_and_rating_sent', async () => {
    const puts = ratingServer();
    page();
    const banner = document.querySelector('.banner .banner__title')!;
    expect(banner.textContent).toMatch(/เส้นทาง|ไม่มีบันทึกตอนจบ|ไม่มีเส้นทาง/);
    const r = within(screen.getByRole('region', { name: 'ให้คะแนนเกม' }));
    expect(await r.findByRole('status', { name: 'คะแนนเกม' })).toHaveProperty('textContent', 'ยังไม่มีคะแนน');
    fireEvent.click(r.getByRole('radio', { name: '4' }));
    fireEvent.click(r.getByRole('button', { name: 'ส่งคะแนน' }));
    expect((await r.findByRole('status', { name: 'คะแนนเกม' })).textContent).toBe('คะแนนเกม 4.00 จาก 1 คน');
    expect(puts).toEqual([expect.objectContaining({ score: 4 })]);
  });

  it('ISK165_C5_rated_sees_average_label', async () => {
    const stub = (rating: GameRatingView) => vi.stubGlobal('fetch', vi.fn(async () => Response.json({ rating })));
    stub({ ...NOT_RATED, mine: { score: 4, comment: '' }, average: 4, raters: 1 });
    page();
    const r = within(screen.getByRole('region', { name: 'ให้คะแนนเกม' }));
    expect((await r.findByRole('status', { name: 'คะแนนเกม' })).textContent).toBe('คะแนนเกม 4.00 จาก 1 คน');
    expect(r.queryByRole('button', { name: 'ส่งคะแนน' })).toBeNull();
    expect(r.getByRole('button', { name: 'แก้คะแนน' })).toBeTruthy();
    cleanup();
    stub({ ...NOT_RATED, mine: null, average: 4, raters: 1 });
    page();
    const again = within(screen.getByRole('region', { name: 'ให้คะแนนเกม' }));
    expect((await again.findByRole('status', { name: 'คะแนนเกม' })).textContent).toBe('คะแนนเกม 4.00 จาก 1 คน');
    expect(again.getByRole('button', { name: 'ส่งคะแนน' })).toBeTruthy();
  });

  it('ISK-144_C3_no_score_badge_is_not_a_button', async () => {
    ratingServer();
    page();
    const badge = await screen.findByText('ยังไม่มีคะแนน');
    expect(badge.closest('button, [role="button"], a, [tabindex]')).toBeNull();
    expect(screen.queryByRole('button', { name: 'ยังไม่มีคะแนน' })).toBeNull();
  });

  it('ISK-144_C4_closed_early_badge_and_reason', () => {
    ratingServer();
    page(CLOSED);
    expect(screen.getByText('ปิดก่อนกำหนด')).toBeTruthy();
    expect(screen.getByText(`เหตุผล: ${CLOSED.game.closeReason!}`)).toBeTruthy();
    expect(document.querySelector('.end-scene__path')).toBeNull();
    expect(document.querySelector('.end-reveal .banner')).toBeNull();
  });
});
