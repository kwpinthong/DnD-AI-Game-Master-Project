// ISK-135: the shared kit pieces (framed Panel, ornate Button, Banner, Divider, AppShell) + the shell in App + token rules.
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../src/App.tsx';
import { Banner, Button, Divider, Panel } from '../src/ui/index.ts';
import { findMockLeaks } from '../scripts/check-bundle.ts';

const SRC = join(dirname(fileURLToPath(import.meta.url)), '..', 'src');

function cssFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? cssFiles(join(dir, e.name)) : e.name.endsWith('.css') ? [join(dir, e.name)] : [],
  );
}

beforeEach(() => localStorage.clear());
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  localStorage.clear();
});

describe('ISK-135 kit', () => {
  it('ISK-135_C1_panel_framed', () => {
    render(<Panel title="ห้องรอ" variant="framed">x</Panel>);
    const framed = screen.getByRole('region', { name: 'ห้องรอ' });
    expect(framed.classList.contains('framed')).toBe(true);
    expect(framed.textContent).toContain('x');
    cleanup();
    render(<Panel title="ห้องรอ">x</Panel>);
    const plain = screen.getByRole('region', { name: 'ห้องรอ' });
    expect(plain.classList.contains('framed')).toBe(false);
    expect(plain.className).toBe('panel panel--ornament');
  });

  it('ISK-135_C2_button_ornate', () => {
    const onClick = vi.fn();
    render(<Button variant="ornate" onClick={onClick}>เริ่ม</Button>);
    fireEvent.click(screen.getByRole('button', { name: 'เริ่ม' }));
    expect(onClick).toHaveBeenCalledTimes(1);
    cleanup();
    const off = vi.fn();
    render(<Button variant="ornate" disabled onClick={off}>เริ่ม</Button>);
    const b = screen.getByRole('button', { name: 'เริ่ม' }) as HTMLButtonElement;
    fireEvent.click(b);
    expect(off).not.toHaveBeenCalled();
    expect(b.disabled).toBe(true);
    cleanup();
    render(<Button variant="primary">ไป</Button>);
    expect(screen.getByRole('button', { name: 'ไป' }).className).toBe('btn btn--primary');
  });

  it('ISK-135_C3_divider_banner', () => {
    render(
      <>
        <Divider />
        <Banner>เกมของฉัน</Banner>
      </>,
    );
    expect(screen.getByRole('separator')).toBeTruthy();
    expect(screen.getByRole('heading', { level: 2, name: 'เกมของฉัน' })).toBeTruthy();
  });
});

describe('ISK-135_C4_app_shell', () => {
  function stub() {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.endsWith('/health')) return Response.json({ ok: true, db: 'connected' });
        return Response.json({ code: 'not_found', message: 'ไม่พบ' }, { status: 404 });
      }),
    );
  }

  it('ISK-135_C4_nav_switches_views', async () => {
    stub();
    render(<App apiBaseUrl="" />);
    const nav = screen.getByRole('navigation');
    const home = within(nav).getByRole('button', { name: 'หน้าแรก' });
    expect(home.getAttribute('aria-current')).toBe('page');
    expect(await screen.findByLabelText('โค้ดเกม')).toBeTruthy();

    const style = within(nav).getByRole('button', { name: 'สไตล์ของฉัน' });
    fireEvent.click(style);
    expect(style.getAttribute('aria-current')).toBe('page');
    expect(home.getAttribute('aria-current')).toBeNull();
    expect(await screen.findByRole('heading', { name: 'สไตล์ของฉัน' })).toBeTruthy();

    fireEvent.click(within(nav).getByRole('button', { name: 'เกมของฉัน' }));
    expect(await screen.findByRole('region', { name: 'เกมของฉัน' })).toBeTruthy();
  });

  it('ISK-135_C4_nav_menu_at_390', () => {
    stub();
    vi.stubGlobal('matchMedia', (q: string) => ({ matches: q.includes('max-width'), addEventListener() {}, removeEventListener() {} }));
    render(<App apiBaseUrl="" />);
    const menu = screen.getByRole('button', { name: /เมนู/ });
    expect(menu.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByRole('button', { name: 'หน้าแรก' })).toBeNull();
    fireEvent.click(menu);
    expect(menu.getAttribute('aria-expanded')).toBe('true');
    for (const n of ['หน้าแรก', 'เกมของฉัน', 'สไตล์ของฉัน']) expect(screen.getByRole('button', { name: n })).toBeTruthy();
  });
});

describe('ISK-135 tokens', () => {
  it('ISK-135_C5_no_raw_hex_outside_tokens', () => {
    for (const f of cssFiles(SRC).filter((f) => !f.endsWith('tokens.css'))) {
      expect(readFileSync(f, 'utf8').match(/#[0-9a-fA-F]{3,8}\b/g), f).toBeNull();
    }
    const tokens = readFileSync(join(SRC, 'tokens.css'), 'utf8');
    for (const t of ['--bg: #0F1A2B', '--panel: #16243A', '--highlight: #F0B44C', '--ornament: #C9A45C']) expect(tokens).toContain(t);
    for (const t of ['--line-strong: #4A6280', '--accent-hover: #5BE0D3', '--placeholder: #8597AC']) expect(tokens).toContain(t);
  });

  it('ISK-135_C6_bundle_check_still_flags_the_gallery', () => {
    expect(findMockLeaks([{ name: 'a.js', content: 'x /dev/gallery y' }])).toHaveLength(1);
    expect(findMockLeaks([{ name: 'a.js', content: 'ok' }])).toHaveLength(0);
  });
});

// keep waitFor imported for async flake guards
void waitFor;
