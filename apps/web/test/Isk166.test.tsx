// ISK-166: review fixes for batch B-061 (admin games: button gap + close dialog like A3).
import type { AdminGameRow } from '@isekai/protocol';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AdminGames } from '../src/AdminGames.tsx';
import { ConfirmDialog } from '../src/ui/ConfirmDialog.tsx';

const cssPath = (f: string) => join(dirname(fileURLToPath(import.meta.url)), '..', 'src', f);
const GAME:AdminGameRow = {
  id: 'g-play',
  name: 'เกมทดสอบ',
  phase: 'playing',
  endedReason: null,
  day: 4,
  period: 'EOSORIA',
  playerCount: 3,
  lastActionAt: '2026-11-23T08:00:00.000Z',
  aiUsd: 0.42,
};

function server() {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL) =>
      new URL(String(input)).pathname === '/api/admin/games' ? Response.json({ games: [GAME] }) : Response.json({ code: 'x', message: 'x' }, { status: 404 }),
    ),
  );
}

function windowWidth(width: number) {
  vi.stubGlobal('matchMedia', (query: string) => {
    const max = /max-width:\s*(\d+)px/.exec(query);
    return { matches: max ? width <= Number(max[1]) : false, media: query, addEventListener: () => {}, removeEventListener: () => {} };
  });
}

const open = () => render(<AdminGames apiBaseUrl="http://api" token="t" onForbidden={() => {}} />);

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('ISK-166', () => {
  it('ISK_166_C2_actions_one_group', async () => {
    const groups: Element[] = [];
    for (const width of [1366, 390]) {
      server();
      windowWidth(width);
      const { unmount } = open();
      const memory = await screen.findByRole('button', { name: 'ดูความจำผู้เล่น เกมทดสอบ' });
      const close = screen.getByRole('button', { name: 'ปิดเกม เกมทดสอบ' });
      const group = memory.closest('.admin-actions');
      expect(group).toBeTruthy();
      expect(close.closest('.admin-actions')).toBe(group);
      groups.push(group!);
      unmount();
    }
    expect(groups).toHaveLength(2);
    const css = readFileSync(cssPath('admin.css'), 'utf8');
    expect(css).toMatch(/\.admin-actions\s*\{[^}]*display:\s*flex[^}]*gap:\s*var\(--space-2\)/);
  });

  it('ISK_166_C3_close_dialog_framed_solid', async () => {
    server();
    windowWidth(1366);
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'ปิดเกม เกมทดสอบ' }));
    const dialog = screen.getByRole('alertdialog');
    expect(dialog.querySelector('section.panel.framed')).toBeTruthy();
    const confirm = within(dialog).getByRole('button', { name: 'ยืนยันปิดเกม' }) as HTMLButtonElement;
    expect(confirm.disabled).toBe(true);
    fireEvent.change(within(dialog).getByLabelText('พิมพ์ชื่อเกมเพื่อยืนยัน'), { target: { value: 'เกมทดสอบ' } });
    await waitFor(() => expect(confirm.disabled).toBe(false));
    expect(confirm.classList.contains('btn--danger-solid')).toBe(true);
    const css = readFileSync(cssPath('theme.css'), 'utf8') + readFileSync(cssPath('ui/confirm-dialog.css'), 'utf8');
    expect(css).toMatch(/\.btn--danger-solid\s*\{[^}]*background:\s*var\(--danger\)/);
  });

  it('ISK_166_C3_other_callers_unchanged', () => {
    render(
      <ConfirmDialog title="t" confirmLabel="ok" cancelLabel="no" onConfirm={() => {}} onCancel={() => {}}>
        x
      </ConfirmDialog>,
    );
    const dialog = screen.getByRole('alertdialog');
    expect(dialog.querySelector('.framed')).toBeNull();
    expect(dialog.className).toBe('dialog');
    expect(screen.getByRole('button', { name: 'ok' }).classList.contains('btn--danger-solid')).toBe(false);
  });
});
