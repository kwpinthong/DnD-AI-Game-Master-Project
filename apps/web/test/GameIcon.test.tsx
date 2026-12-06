import { BUILTIN_ICON_NAMES } from '@isekai/protocol';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { GameIcon } from '../src/ui/GameIcon.tsx';
import { IconPicker } from '../src/ui/IconPicker.tsx';

const ICON_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'assets', 'icons');
const ID = 'a'.repeat(64);
const FALLBACK = { kind: 'builtin', name: 'fx-debuff' } as const;

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function picker(over: Partial<Parameters<typeof IconPicker>[0]> = {}) {
  const onChange = vi.fn();
  render(<IconPicker apiBaseUrl="http://api" token="tok" value={undefined} onChange={onChange} fallback={FALLBACK} {...over} />);
  return onChange;
}
const fileInput = () => screen.getByLabelText(/เลือกไฟล์/) as HTMLInputElement;
const pick = (file: File) => fireEvent.change(fileInput(), { target: { files: [file] } });
const bytes = (n: number, type: string, name: string) => new File([new Uint8Array(n)], name, { type });

describe('ISK-121', () => {
  it('ISK-121_C1_svg_files', () => {
    const files = readdirSync(ICON_DIR).filter((f) => /^fx-.*\.svg$/.test(f)).sort();
    expect(files).toEqual(BUILTIN_ICON_NAMES.map((n) => `${n}.svg`).sort());
    for (const f of files) {
      const text = readFileSync(join(ICON_DIR, f), 'utf8');
      expect(Buffer.byteLength(text), f).toBeLessThanOrEqual(2048);
      expect(text, f).toContain('viewBox="0 0 24 24"');
      expect(text, f).not.toMatch(/\swidth=|\sheight=|#[0-9a-fA-F]{3,8}\b/);
    }
  });

  it('ISK-121_C2_game_icon', () => {
    const { rerender, container } = render(<GameIcon icon={{ kind: 'builtin', name: 'fx-poison' }} label="พิษ" />);
    expect(screen.getByRole('img', { name: 'พิษ' })).toBeTruthy();
    rerender(<GameIcon icon={{ kind: 'upload', id: ID }} label="พิษ" fallback={FALLBACK} />);
    const img = screen.getByAltText('พิษ');
    expect(img.getAttribute('src')).toBe(`/api/images/${ID}`);
    expect(img.getAttribute('loading')).toBe('lazy');
    fireEvent.error(img);
    expect(container.querySelector('img')).toBeNull();
    expect(screen.getByRole('img', { name: 'พิษ' })).toBeTruthy();
  });

  it('ISK-121_C3_search_and_pick', () => {
    const onChange = picker();
    const search = screen.getByRole('searchbox');
    fireEvent.change(search, { target: { value: 'พิษ' } });
    const grid = screen.getByRole('listbox');
    expect(within(grid).getAllByRole('option')).toHaveLength(1);
    expect(within(grid).getByRole('option', { name: /พิษ/ })).toBeTruthy();
    fireEvent.change(search, { target: { value: 'zzz' } });
    expect(screen.getByText('ไม่พบไอคอน')).toBeTruthy();
    fireEvent.change(search, { target: { value: 'fear' } });
    fireEvent.click(screen.getByRole('option', { name: /กลัว/ }));
    expect(onChange).toHaveBeenCalledWith({ kind: 'builtin', name: 'fx-fear' });
  });

  it('ISK-121_C4_upload', async () => {
    let release!: (r: Response) => void;
    const fetchMock = vi.fn(() => new Promise<Response>((r) => (release = r)));
    vi.stubGlobal('fetch', fetchMock);
    const onChange = picker();
    fireEvent.click(screen.getByRole('tab', { name: 'อัปโหลด' }));
    pick(bytes(10240, 'image/png', 'a.png'));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    expect((fetchMock.mock.calls[0] as unknown[])[0]).toBe('http://api/api/admin/images');
    expect(screen.getByText('กำลังอัปโหลด…')).toBeTruthy();
    expect(fileInput().disabled).toBe(true);
    release(new Response(JSON.stringify({ id: ID }), { status: 201, headers: { 'content-type': 'application/json' } }));
    await waitFor(() => expect(onChange).toHaveBeenCalledWith({ kind: 'upload', id: ID }));

    fetchMock.mockClear();
    pick(bytes(204801, 'image/png', 'big.png'));
    expect(screen.getByText('รูปใหญ่เกิน 200 KB')).toBeTruthy();
    pick(bytes(100, 'image/jpeg', 'a.jpg'));
    expect(screen.getByText('รับเฉพาะ PNG หรือ WebP')).toBeTruthy();
    expect(fetchMock).not.toHaveBeenCalled();

    onChange.mockClear();
    fetchMock.mockImplementation(async () => new Response(JSON.stringify({ code: 'image_too_large', message: 'รูปใหญ่เกิน 200 KB' }), { status: 413, headers: { 'content-type': 'application/json' } }));
    pick(bytes(100, 'image/png', 'b.png'));
    await waitFor(() => expect(screen.getByText('รูปใหญ่เกิน 200 KB')).toBeTruthy());
    expect(onChange).not.toHaveBeenCalled();
  });

  it('ISK-121_C5_reset_and_keyboard', () => {
    const onChange = picker({ value: { kind: 'builtin', name: 'fx-fear' } });
    fireEvent.click(screen.getByRole('button', { name: 'ใช้ไอคอนตามประเภท' }));
    expect(onChange).toHaveBeenCalledWith(undefined);
    cleanup();
    const again = picker();
    expect(within(screen.getByTestId('icon-preview')).getByRole('img', { name: /ตามประเภท/ })).toBeTruthy();
    // a native <button> is reached by Tab and fires click on Enter / Space in a real browser
    const opt = screen.getByRole('option', { name: /กลัว/ });
    expect(opt.tagName).toBe('BUTTON');
    expect(opt.tabIndex).toBeGreaterThanOrEqual(0);
    fireEvent.click(opt);
    expect(again).toHaveBeenCalledWith({ kind: 'builtin', name: 'fx-fear' });
  });
});
