import { ASSET_ALIGNMENTS, ASSET_RANKS, ASSET_TRIGGER_TYPES, fallbackIcon, type IconRef } from '@isekai/protocol';

/**
 * ISK-122: a data set as a table + a form. A set is only a list of fields (what the form shows) and columns (what the
 * table shows); the editor in GameDataTable.tsx draws any set from this. ISK-123 adds the other sets here.
 */
export type Row = Record<string, unknown>;
export type FieldKind = 'text' | 'textarea' | 'number' | 'enum' | 'set' | 'tags' | 'effects' | 'icon';
export interface TableField {
  key: string;
  label: string;
  kind: FieldKind;
  options?: readonly string[];
  /** enum only: an empty choice saves null. */
  nullable?: boolean;
}
export interface TableColumn {
  key: string;
  label: string;
}
export interface TableSet {
  fields: readonly TableField[];
  columns: readonly TableColumn[];
  blank: Row;
  /** The icon shown when a row has none. */
  fallback: (row: Row) => IconRef;
}

export const DURATION_UNITS = ['instant', 'passive', 'end_of_period', 'hit', 'period', 'day'] as const;
export const COUNTED_UNITS: readonly string[] = ['hit', 'period', 'day'];

const rank: TableField = { key: 'rank', label: 'Rank', kind: 'enum', options: ASSET_RANKS };
const alignment: TableField = { key: 'alignment', label: 'Alignment', kind: 'enum', options: ASSET_ALIGNMENTS };
const trigger: TableField = { key: 'triggerType', label: 'Trigger', kind: 'enum', options: ASSET_TRIGGER_TYPES };
const common: readonly TableField[] = [
  { key: 'dailyLimit', label: 'ใช้ได้ต่อวัน (0 = ไม่จำกัด)', kind: 'number' },
  { key: 'matchVerbTags', label: 'Verb tags', kind: 'tags' },
  { key: 'matchTargetTags', label: 'Target tags', kind: 'tags' },
  { key: 'effects', label: 'Effects', kind: 'effects' },
  { key: 'note', label: 'หมายเหตุ', kind: 'textarea' },
  { key: 'icon', label: 'ไอคอน', kind: 'icon' },
];
const byTrigger = (row: Row) => fallbackIcon({ triggerType: typeof row.triggerType === 'string' ? row.triggerType : null });

export const TABLE_SETS: Readonly<Record<string, TableSet>> = {
  Ability: {
    fields: [
      { key: 'name', label: 'ชื่อ', kind: 'text' },
      rank,
      alignment,
      { key: 'category', label: 'หมวด', kind: 'text' },
      { key: 'description', label: 'คำอธิบาย', kind: 'textarea' },
      { key: 'descriptionEn', label: 'คำอธิบาย (อังกฤษ, AI อ่าน)', kind: 'textarea' },
      { key: 'condition', label: 'เงื่อนไข', kind: 'textarea' },
      { key: 'quote', label: 'คำพูด', kind: 'textarea' },
      trigger,
      ...common,
    ],
    columns: [
      { key: 'icon', label: 'รูป' },
      { key: 'name', label: 'ชื่อ' },
      { key: 'rank', label: 'Rank' },
      { key: 'alignment', label: 'Alignment' },
      { key: 'triggerType', label: 'Trigger' },
    ],
    blank: { rank: 'F', alignment: 'Neutral', name: '', category: '', description: '', condition: '', quote: '', triggerType: 'Active', dailyLimit: 0, matchVerbTags: [], matchTargetTags: [], effects: [], note: '' },
    fallback: byTrigger,
  },
  Item: {
    fields: [
      { key: 'name', label: 'ชื่อ', kind: 'text' },
      { key: 'nameEn', label: 'ชื่ออังกฤษ', kind: 'text' },
      rank,
      alignment,
      { key: 'category', label: 'หมวด', kind: 'text' },
      { key: 'buffType', label: 'ประเภทผล', kind: 'text' },
      { key: 'effect', label: 'ผล', kind: 'textarea' },
      { key: 'effectEn', label: 'ผล (อังกฤษ, AI อ่าน)', kind: 'textarea' },
      { key: 'synergy', label: 'Synergy', kind: 'textarea' },
      { key: 'description', label: 'คำอธิบาย', kind: 'textarea' },
      trigger,
      ...common,
    ],
    columns: [
      { key: 'icon', label: 'รูป' },
      { key: 'name', label: 'ชื่อ' },
      { key: 'rank', label: 'Rank' },
    ],
    blank: { rank: 'F', alignment: 'Neutral', category: '', name: '', nameEn: '', buffType: '', effect: '', synergy: '', description: '', triggerType: 'Passive', dailyLimit: 0, matchVerbTags: [], matchTargetTags: [], effects: [], note: '' },
    fallback: byTrigger,
  },
  Status: {
    fields: [
      { key: 'name', label: 'ชื่อ', kind: 'text' },
      { key: 'kind', label: 'ชนิด (buff / debuff)', kind: 'enum', options: ['buff', 'debuff'] },
      { key: 'description', label: 'คำอธิบาย', kind: 'textarea' },
      { key: 'sources', label: 'ที่มา (skill / item)', kind: 'tags' },
      { key: 'icon', label: 'ไอคอน', kind: 'icon' },
    ],
    columns: [
      { key: 'icon', label: 'รูป' },
      { key: 'name', label: 'ชื่อ' },
      { key: 'kind', label: 'buff/debuff' },
    ],
    blank: { name: '', kind: 'buff', description: '', sources: [] },
    fallback: (row) => fallbackIcon({ status: row.kind === 'debuff' ? 'debuff' : 'buff' }),
  },
};

const isObject = (v: unknown): v is Row => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Client-side check the server also makes: a hit / period / day duration needs a whole count >= 1. Keys use the server's path form. */
export function durationProblems(rows: readonly Row[]): Record<string, string> {
  const found: Record<string, string> = {};
  rows.forEach((row, i) => {
    if (!Array.isArray(row.effects)) return;
    row.effects.forEach((effect, j) => {
      const duration = isObject(effect) && isObject(effect.duration) ? effect.duration : undefined;
      if (!duration || !COUNTED_UNITS.includes(String(duration.unit))) return;
      const count = duration.count;
      if (typeof count !== 'number' || !Number.isInteger(count) || count < 1) found[`[${i}].effects[${j}].duration.count`] = 'ต้องกรอกจำนวนเต็ม 1 ขึ้นไป';
    });
  });
  return found;
}
