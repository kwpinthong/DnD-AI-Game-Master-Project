import type { CharacterView, StatusView } from '@isekai/protocol';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { execSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { SelfStatus } from '../src/play/SelfColumn.tsx';
import { avatarArt } from '../src/play/ring-art.ts';
import { GameIcon } from '../src/ui/GameIcon.tsx';
import { skillArt, statusArt } from '../src/ui/gen-art.ts';

afterEach(cleanup);
const WEB = join(dirname(fileURLToPath(import.meta.url)), '..');

describe('ISK-136', () => {
  it('ISK-136_C1_skill_art', () => {
    expect(skillArt('The First Light')).toContain('skill-the-first-light');
    expect(skillArt('  the first light ')).toContain('skill-the-first-light');
    expect(skillArt("Puppeteer's Crown")).toBe(skillArt('Puppeteer’s Crown'));
    expect(skillArt("Puppeteer's Crown")).toBeTruthy();
    expect(skillArt('spare-good')).toBeNull();
    expect(skillArt('ไม่มีสกิลนี้')).toBeNull();
  });

  it('ISK-136_C2_status_art', () => {
    expect(statusArt('หวาดกลัว')).toContain('status-fear');
    expect(statusArt('ง่วงซึม')).toContain('status-drowsy');
    expect(statusArt('ไม่มี')).toBeNull();
  });

  it('ISK-136_C3_upload_chain', () => {
    render(<GameIcon icon={{ kind: 'upload', id: 'img1' }} label="หวาดกลัว" art={statusArt('หวาดกลัว')!} />);
    const img = () => screen.getByRole('img', { name: 'หวาดกลัว' });
    expect(img().getAttribute('src')).toBe('/api/images/img1');
    fireEvent.error(img());
    expect(img().getAttribute('src')).toContain('status-fear');
    fireEvent.error(img());
    expect(img().tagName).not.toBe('IMG');
    expect(img().getAttribute('aria-label')).toBe('หวาดกลัว');
  });

  it('ISK-136_C4_builtin_and_null', () => {
    const url = '/x/art.webp';
    const { container, rerender } = render(<GameIcon icon={{ kind: 'builtin', name: 'fx-buff' }} label="พร" art={url} />);
    expect(container.querySelector('img')).toBeNull();
    expect(screen.getByRole('img', { name: 'พร' }).tagName).not.toBe('IMG');
    rerender(<GameIcon icon={null} label="พร" art={url} />);
    expect(screen.getByRole('img', { name: 'พร' }).getAttribute('src')).toBe(url);
    rerender(<GameIcon icon={null} label="พร" />);
    expect(container.querySelector('img')).toBeNull();
    expect(screen.getByRole('img', { name: 'พร' })).toBeTruthy();
  });

  it('ISK-136_C5_avatar_v2', () => {
    const a = avatarArt('avatar-03')!;
    expect(a.src).toContain('avatars/v2/avatar-03');
    expect(a.srcSet).toBe(a.src);
    const v1Only = readdirSync(join(WEB, 'src/assets/avatars'))
      .map((f) => /^(avatar-\d+)\.webp$/.exec(f)?.[1])
      .find((id) => id && !existsSync(join(WEB, `src/assets/avatars/v2/${id}.webp`)));
    if (v1Only) {
      const v1 = avatarArt(v1Only)!;
      expect(v1.src).not.toContain('/v2/');
      expect(v1.srcSet).toContain('2x');
    }
    expect(avatarArt('avatar-nope')).toBeNull();
    expect(avatarArt(null)).toBeNull();
  });

  it('ISK-136_C6_chip', () => {
    const base: StatusView = { label: 'หวาดกลัว', kind: 'debuff', description: 'กลัวจนขาสั่น', icon: null as never };
    const character = { name: 'ลิน', appearance: '', personality: '', avatarId: null, appearanceTraits: null, hp: { current: 20, max: 30 }, stamina: { current: 20, max: 30 }, coins: 3, socialTitle: 'x', conduct: 'y', statuses: [base], strength: null, weakness: null, editable: false } as CharacterView;
    const { container, rerender } = render(<SelfStatus character={character} secret="s" drowsy={false} />);
    expect(container.querySelector('li img')!.getAttribute('src')).toContain('status-fear');
    rerender(<SelfStatus character={{ ...character, statuses: [{ ...base, icon: { kind: 'builtin', name: 'fx-fear' } }] }} secret="s" drowsy={false} />);
    expect(container.querySelector('li img')).toBeNull();
    expect(container.querySelector('li [role=img]')).toBeTruthy();
    expect(container.querySelector('li')!.textContent).toBe('หวาดกลัว');
  });

  it('ISK-136_C7_no_note_in_dist', () => {
    const dist = join(WEB, 'dist');
    execSync('pnpm build', { cwd: WEB, stdio: 'ignore' });
    const walk = (d: string): string[] => readdirSync(d).flatMap((f) => (statSync(join(d, f)).isDirectory() ? walk(join(d, f)) : [join(d, f)]));
    const js = walk(dist).filter((f) => /\.(js|css|html|json)$/.test(f));
    expect(js.length).toBeGreaterThan(0);
    expect(js.filter((f) => /GPT Image 2\.5|is secret and is not shipped/.test(readFileSync(f, 'utf8')))).toEqual([]);
  }, 300000);
});
