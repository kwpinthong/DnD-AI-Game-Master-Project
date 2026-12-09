import { BUILTIN_ICON_NAMES, type BuiltinIconName, type IconRef } from '@isekai/protocol';
import { useState } from 'react';
import { postAdminImage } from '../admin-api.ts';
import { GameIcon } from './GameIcon.tsx';
import './icon-picker.css';

/** Thai name of each built-in icon (the search box also matches the English part of the file name). */
export const ICON_LABELS: Readonly<Record<BuiltinIconName, string>> = {
  'fx-buff': 'เสริมพลัง',
  'fx-debuff': 'ลดพลัง',
  'fx-active': 'ใช้งาน',
  'fx-passive': 'ติดตัว',
  'fx-poison': 'พิษ',
  'fx-fear': 'กลัว',
  'fx-sleep': 'หลับ',
  'fx-shield': 'โล่',
  'fx-heal': 'รักษา',
  'fx-curse': 'คำสาป',
  'fx-blessing': 'พร',
  'fx-stun': 'มึนงง',
  'fx-bleed': 'เลือดออก',
  'fx-burn': 'ไฟไหม้',
  'fx-freeze': 'แข็งตัว',
  'fx-speed': 'เร็ว',
  'fx-slow': 'ช้า',
  'fx-luck': 'โชค',
  'fx-karma': 'กรรม',
  'fx-stealth': 'ซ่อนตัว',
  'fx-sight': 'มองเห็น',
  'fx-charm': 'เสน่ห์',
  'fx-rage': 'คลั่ง',
  'fx-silence': 'เงียบ',
};

const MAX_BYTES = 200 * 1024;
const TYPES = ['image/png', 'image/webp'];

export type IconPickerProps = {
  apiBaseUrl: string;
  token: string;
  /** undefined = not set: the game shows the icon by type (`fallback`). */
  value: IconRef | undefined;
  onChange: (value: IconRef | undefined) => void;
  fallback: IconRef;
  /** ISK-150: the gen-v1 picture a row without an icon shows. */
  art?: string | undefined;
  /** Dev Gallery only: start in the upload tab already busy or with an error, to show those states. */
  demo?: { busy?: boolean; error?: string };
};

/** ISK-121: admin picker. A built-in icon from the library, an uploaded PNG/WebP, or none (icon by type). */
export function IconPicker({ apiBaseUrl, token, value, onChange, fallback, art, demo }: IconPickerProps) {
  const [tab, setTab] = useState<'library' | 'upload'>(demo ? 'upload' : 'library');
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState(demo?.busy ?? false);
  const [error, setError] = useState<string | null>(demo?.error ?? null);

  const q = query.trim().toLowerCase();
  const shown = BUILTIN_ICON_NAMES.filter((n) => !q || ICON_LABELS[n].includes(q) || n.slice(3).includes(q));

  async function upload(file: File | undefined) {
    if (!file) return;
    if (!TYPES.includes(file.type)) return setError('รับเฉพาะ PNG หรือ WebP');
    if (file.size > MAX_BYTES) return setError('รูปใหญ่เกิน 200 KB');
    setError(null);
    setBusy(true);
    const res = await postAdminImage(apiBaseUrl, token, file);
    setBusy(false);
    if (res.kind === 'ok') onChange({ kind: 'upload', id: res.data.id });
    else setError(res.message);
  }

  const previewLabel = !value ? 'ไอคอนตามประเภท' : value.kind === 'builtin' ? ICON_LABELS[value.name] : 'รูปที่อัปโหลด';

  return (
    <div className="icon-picker">
      <div className="icon-picker__now">
        <span data-testid="icon-preview" className="icon-picker__preview">
          <GameIcon icon={value ?? fallback} label={previewLabel} size={40} fallback={fallback} art={art} />
        </span>
        <span className="icon-picker__now-text">{value ? previewLabel : 'ยังไม่ได้เลือก ใช้ไอคอนตามประเภท'}</span>
        <button type="button" className="icon-picker__reset" disabled={!value} onClick={() => onChange(undefined)}>
          ใช้ไอคอนตามประเภท
        </button>
      </div>

      <div role="tablist" className="icon-picker__tabs">
        {(['library', 'upload'] as const).map((t) => (
          <button key={t} type="button" role="tab" aria-selected={tab === t} onClick={() => setTab(t)}>
            {t === 'library' ? 'คลังไอคอน' : 'อัปโหลด'}
          </button>
        ))}
      </div>

      {tab === 'library' ? (
        <div role="tabpanel">
          <input type="search" className="icon-picker__search" aria-label="ค้นหาไอคอน" placeholder="ค้นหา เช่น พิษ หรือ poison" value={query} onChange={(e) => setQuery(e.target.value)} />
          {shown.length ? (
            <div role="listbox" aria-label="คลังไอคอน" className="icon-picker__grid">
              {shown.map((n) => (
                <button key={n} type="button" role="option" aria-label={ICON_LABELS[n]} aria-selected={value?.kind === 'builtin' && value.name === n} onClick={() => onChange({ kind: 'builtin', name: n })}>
                  <GameIcon icon={{ kind: 'builtin', name: n }} label={ICON_LABELS[n]} size={28} />
                  <span>{ICON_LABELS[n]}</span>
                </button>
              ))}
            </div>
          ) : (
            <p className="icon-picker__empty">ไม่พบไอคอน</p>
          )}
        </div>
      ) : (
        <div role="tabpanel">
          <label className={busy ? 'icon-picker__file icon-picker__file--busy' : 'icon-picker__file'}>
            <span>เลือกไฟล์ PNG หรือ WebP (ไม่เกิน 200 KB)</span>
            <input
              type="file"
              accept="image/png,image/webp"
              aria-label="เลือกไฟล์ PNG หรือ WebP"
              disabled={busy}
              onChange={(e) => {
                void upload(e.target.files?.[0]);
                e.target.value = '';
              }}
            />
          </label>
          {busy && <p className="icon-picker__busy" role="status">กำลังอัปโหลด…</p>}
        </div>
      )}
      {error && <p className="field-error" role="alert">{error}</p>}
    </div>
  );
}
