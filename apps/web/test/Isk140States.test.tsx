// ISK-140: shared empty / loading / error states (mockup S1) and the my-style page (E9).
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MyStyle } from '../src/MyStyle.tsx';
import { EmptyState, ErrorState, Skeleton } from '../src/ui/parts.tsx';
import { uiText } from '../src/ui/strings.ts';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const STYLE = { verbs: [{ verb: 'OBSERVE', count: 14 }], summary: 'ชอบสังเกตก่อนลงมือ' };

function stub(reply: () => Response) {
  vi.stubGlobal('fetch', vi.fn(async () => reply()));
}

async function lookUp() {
  fireEvent.change(screen.getByLabelText('รหัสผู้เล่น'), { target: { value: 'NOKA-2026' } });
  fireEvent.click(screen.getByRole('button', { name: 'ดูสไตล์' }));
}

describe('ISK-140 shared states + my style', () => {
  it('ISK-140_C1_error_state_retry', () => {
    const fn = vi.fn();
    const { unmount } = render(<ErrorState message="โหลดไม่ได้" onRetry={fn} />);
    const alert = screen.getByRole('alert');
    expect(alert.textContent).toContain('โหลดไม่ได้');
    fireEvent.click(screen.getByRole('button', { name: 'ลองใหม่' }));
    expect(fn).toHaveBeenCalledTimes(1);
    unmount();
    render(<ErrorState message="โหลดไม่ได้" />);
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('ISK-140_C2_skeleton_and_empty', () => {
    const { unmount } = render(<Skeleton lines={3} />);
    expect(screen.getByRole('status', { name: uiText.skeleton })).toBeTruthy();
    unmount();
    render(<EmptyState title="ยังไม่มีเกม" action={<button type="button">สร้างเกม</button>} />);
    expect(screen.getByText('ยังไม่มีเกม')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'สร้างเกม' })).toBeTruthy();
  });

  it('ISK-140_C3_my_style_data_empty_error', async () => {
    stub(() => Response.json({ style: STYLE, optOut: false }));
    render(<MyStyle apiBaseUrl="http://api" />);
    await lookUp();
    expect(await screen.findByText('ชอบสังเกตก่อนลงมือ')).toBeTruthy();
    expect(screen.getByText('OBSERVE')).toBeTruthy();
    cleanup();

    stub(() => Response.json({ style: null, optOut: false }));
    render(<MyStyle apiBaseUrl="http://api" />);
    await lookUp();
    expect(await screen.findByText('ยังไม่มีสไตล์ที่เก็บ')).toBeTruthy();
    cleanup();

    stub(() => Response.json({ code: 'not_found', message: 'ไม่พบ' }, { status: 404 }));
    render(<MyStyle apiBaseUrl="http://api" />);
    await lookUp();
    await waitFor(() => expect(screen.getByRole('alert').classList.contains('state--error')).toBe(true));
  });
});
