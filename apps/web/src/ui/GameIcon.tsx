import type { IconRef } from '@isekai/protocol';
import { useState, type CSSProperties } from 'react';
import { MaskIcon } from './MaskIcon.tsx';

const FILES = import.meta.glob<string>('../assets/icons/fx-*.svg', { eager: true, import: 'default' });
/** "fx-poison" -> URL of its SVG. */
export const BUILTIN_ICON_URLS: Readonly<Record<string, string>> = Object.fromEntries(Object.entries(FILES).map(([path, url]) => [/(fx-[a-z]+)\.svg$/.exec(path)![1]!, url]));

/**
 * ISK-121 + ISK-136: the one place that draws an IconRef. Order: uploaded picture, then the admin-picked built-in, then
 * `art` (gen-v1 picture), then the built-in `fallback` by kind. A built-in equal to `fallback` is the server's default,
 * not an admin pick, so `art` wins over it. A picture that fails to load drops to the next step; the label is always the accessible name.
 */
/** ISK-150: where the picture GameIcon draws comes from (same order as GameIcon). */
export function iconSource(icon: IconRef | null | undefined, fallback: IconRef | undefined, art: string | null | undefined): string {
  if (icon?.kind === 'upload') return 'รูปที่อัปโหลด';
  if (icon?.kind === 'builtin' && !(fallback?.kind === 'builtin' && icon.name === fallback.name)) return 'ไอคอนที่เลือก';
  return art ? 'รูปตั้งต้น (gen-v1)' : 'ไอคอนตามประเภท';
}

export function GameIcon({ icon, label, size = 24, fallback, art }: { icon: IconRef | null; label: string; size?: number; fallback?: IconRef; art?: string | undefined }) {
  const [failed, setFailedAll] = useState<readonly string[]>([]);
  const setFailed = (src: string) => setFailedAll((f) => [...f, src]);
  const style = { fontSize: size, width: size, height: size } as CSSProperties;
  const img = (src: string) => <img className="game-icon game-icon--img" src={src} alt={label} loading="lazy" style={style} onError={() => setFailed(src)} />;
  if (icon?.kind === 'upload') {
    const src = `/api/images/${icon.id}`;
    if (!failed.includes(src)) return img(src);
  }
  const picked = icon?.kind === 'builtin' && !(art && fallback?.kind === 'builtin' && icon.name === fallback.name) ? icon : null;
  if (!picked && art && !failed.includes(art)) return img(art);
  const shown = picked ?? fallback ?? { kind: 'builtin' as const, name: 'fx-passive' as const };
  const src = shown.kind === 'builtin' ? BUILTIN_ICON_URLS[shown.name] : undefined;
  return (
    <span className="game-icon" role="img" aria-label={label} style={style}>
      {src && <MaskIcon src={src} />}
    </span>
  );
}
