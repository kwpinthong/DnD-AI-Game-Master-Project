import type { IconRef } from '@isekai/protocol';
import { useState, type CSSProperties } from 'react';
import { MaskIcon } from './MaskIcon.tsx';

const FILES = import.meta.glob<string>('../assets/icons/fx-*.svg', { eager: true, import: 'default' });
/** "fx-poison" -> URL of its SVG. */
export const BUILTIN_ICON_URLS: Readonly<Record<string, string>> = Object.fromEntries(Object.entries(FILES).map(([path, url]) => [/(fx-[a-z]+)\.svg$/.exec(path)![1]!, url]));

/**
 * ISK-121: the one place that draws an IconRef. builtin = the SVG painted in the text colour; upload = the stored picture,
 * and if it cannot load, the built-in `fallback` (so the label never loses its icon). The label is always the accessible name.
 */
export function GameIcon({ icon, label, size = 24, fallback }: { icon: IconRef; label: string; size?: number; fallback?: IconRef }) {
  const [failedId, setFailedId] = useState<string | null>(null);
  const style = { fontSize: size, width: size, height: size } as CSSProperties;
  if (icon.kind === 'upload' && failedId !== icon.id) {
    return <img className="game-icon game-icon--img" src={`/api/images/${icon.id}`} alt={label} loading="lazy" style={style} onError={() => setFailedId(icon.id)} />;
  }
  const shown = icon.kind === 'builtin' ? icon : (fallback ?? { kind: 'builtin' as const, name: 'fx-passive' as const });
  const src = shown.kind === 'builtin' ? BUILTIN_ICON_URLS[shown.name] : undefined;
  return (
    <span className="game-icon" role="img" aria-label={label} style={style}>
      {src && <MaskIcon src={src} />}
    </span>
  );
}
