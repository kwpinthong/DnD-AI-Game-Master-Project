import {
  APPEARANCE_CATEGORIES,
  PERSONALITY_CATEGORIES,
  ASSET_ALIGNMENTS,
  ASSET_LOCATION_SAFETIES,
  ASSET_PERIODS,
  ASSET_RANKS,
  ASSET_REST_QUALITIES,
  ASSET_SITUATIONS,
  ASSET_TRIGGER_TYPES,
  ASSET_WEATHERS,
  fallbackIcon,
  type IconRef,
} from '@isekai/protocol';
import { skillArt, statusArt } from '../ui/gen-art.ts';

/**
 * ISK-122: a data set as a table + a form. A set is only a list of fields (what the form shows) and columns (what the
 * table shows); the editor in GameDataTable.tsx draws any set from this. ISK-123 adds the other sets here.
 */
export type Row = Record<string, unknown>;
export type FieldKind = 'text' | 'textarea' | 'number' | 'enum' | 'set' | 'tags' | 'effects' | 'icon' | 'json' | 'bool';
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
  /** A column keyed `name` or `title` is the one that opens the row and holds the copy / delete buttons. */
  columns: readonly TableColumn[];
  /** ISK-180: the small line under the name in the list (empty = none). */
  sub?: (row: Row) => string;
  blank: Row;
  /** The icon shown when a row has none. */
  fallback: (row: Row) => IconRef;
  /** ISK-150: the gen-v1 picture of a row (by name), if the set has any. */
  art?: (row: Row) => string | null;
  /** What names a row (search, buttons); default its `name`. */
  title?: (row: Row) => string;
  /** The row a copy starts from; default: the same row with " (สำเนา)" after its name. */
  copy?: (row: Row) => Row;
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
/** `extra`: columns the sheet had that the schema does not know, text → text; a small JSON box of its own. Empty = none. */
const extra: TableField = { key: 'extra', label: 'extra (JSON, ข้อความต่อข้อความ)', kind: 'json' };
/** A set without icons never shows this. */
const SIDES: Readonly<Record<string, string>> = { Good: 'ฝ่ายดี', Evil: 'ฝ่ายชั่ว', Neutral: 'กลาง' };
const alignmentSide = (row: Row) => SIDES[String(row.alignment)] ?? '';

/** ISK-180: the Thai name of a data set on its pill (the rest keep the file name). */
export const SET_LABELS: Readonly<Record<string, string>> = {
  Ability: 'ความสามารถ',
  Status: 'สถานะ',
  Item: 'ไอเทม',
  NPC: 'NPC',
  Location: 'สถานที่',
  NPC_Schedule: 'ตารางเวลา NPC',
  Voice: 'เสียง NPC',
  Player_Memory: 'ความจำผู้เล่น',
  Start_Scenarios: 'ฉากเริ่ม',
  System_Rules: 'กฎระบบ',
  World_Timeline: 'ไทม์ไลน์โลก',
  Server_Lines: 'ข้อความระบบ',
  Appearance_Options: 'ตัวเลือกรูปลักษณ์',
  Personality_Options: 'คลังบุคลิก',
};

const plain = () => fallbackIcon({ status: 'buff' });
const nameOf = (row: Row) => (typeof row.name === 'string' ? row.name : '');
const byTrigger =(row: Row) => fallbackIcon({ triggerType: typeof row.triggerType === 'string' ? row.triggerType : null });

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
      { key: 'icon', label: 'ไอคอน' },
      { key: 'name', label: 'ชื่อ' },
      { key: 'category', label: 'ประเภท' },
      { key: 'rank', label: 'แรงก์' },
    ],
    sub: alignmentSide,
    blank: { rank: 'F', alignment: 'Neutral', name: '', category: '', description: '', condition: '', quote: '', triggerType: 'Active', dailyLimit: 0, matchVerbTags: [], matchTargetTags: [], effects: [], note: '' },
    fallback: byTrigger,
    art: (row) => skillArt(nameOf(row)),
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
      { key: 'icon', label: 'ไอคอน' },
      { key: 'name', label: 'ชื่อ' },
      { key: 'category', label: 'ประเภท' },
      { key: 'rank', label: 'แรงก์' },
    ],
    sub: alignmentSide,
    blank: { rank: 'F', alignment: 'Neutral', category: '', name: '', nameEn: '', buffType: '', effect: '', synergy: '', description: '', triggerType: 'Passive', dailyLimit: 0, matchVerbTags: [], matchTargetTags: [], effects: [], note: '' },
    fallback: byTrigger,
    art: (row) => skillArt(nameOf(row)),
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
      { key: 'icon', label: 'ไอคอน' },
      { key: 'name', label: 'ชื่อ' },
      { key: 'kind', label: 'ประเภท' },
      { key: 'sources', label: 'มาจาก' },
    ],
    sub: (row) => String(row.key ?? row.id ?? ''),
    blank: { name: '', kind: 'buff', description: '', sources: [] },
    fallback: (row) => fallbackIcon({ status: row.kind === 'debuff' ? 'debuff' : 'buff' }),
    art: (row) => statusArt(nameOf(row)),
  },
  NPC: {
    fields: [
      { key: 'name', label: 'ชื่อ / สถานะเริ่มต้น', kind: 'text' },
      { key: 'grade', label: 'Grade', kind: 'enum', options: ASSET_RANKS },
      { key: 'alignments', label: 'Alignment', kind: 'set', options: ASSET_ALIGNMENTS },
      { key: 'aliases', label: 'ชื่อเรียกสั้น', kind: 'tags' },
      { key: 'publicAlias', label: 'ชื่อที่ผู้เล่นเห็น (Public_Alias)', kind: 'text' },
      { key: 'farewell', label: 'คำลา (Farewell)', kind: 'text' },
      { key: 'trueName', label: 'ชื่อจริง', kind: 'text' },
      { key: 'lore', label: 'Lore', kind: 'textarea' },
      // GEN-165: what the AI reads instead of Lore (names stay Thai); empty = the AI reads the Thai Lore.
      { key: 'loreEn', label: 'Lore ภาษาอังกฤษ (AI อ่าน ผู้เล่นไม่เห็น ชื่อคงเป็นไทย)', kind: 'textarea' },
      { key: 'unlockCondition', label: 'เงื่อนไขปลดล็อก', kind: 'textarea' },
      { key: 'rewards', label: 'รางวัล', kind: 'textarea' },
      { key: 'matchVerbTags', label: 'Verb tags', kind: 'tags' },
      { key: 'matchTargetTags', label: 'Target tags', kind: 'tags' },
      { key: 'note', label: 'หมายเหตุ', kind: 'textarea' },
      extra,
    ],
    columns: [
      { key: 'name', label: 'ชื่อ' },
      { key: 'grade', label: 'เกรด' },
      { key: 'alignments', label: 'ฝ่าย' },
    ],
    blank: { grade: 'F', alignments: [], name: '', aliases: [], trueName: '', lore: '', unlockCondition: '', rewards: '', matchVerbTags: [], matchTargetTags: [], publicAlias: '', farewell: '', note: '' },
    fallback: plain,
  },
  Location: {
    fields: [
      { key: 'name', label: 'ชื่อ', kind: 'text' },
      { key: 'zone', label: 'โซน', kind: 'text' },
      { key: 'safety', label: 'ความปลอดภัย (Safety)', kind: 'enum', options: ASSET_LOCATION_SAFETIES, nullable: true },
      { key: 'restQuality', label: 'คุณภาพการพัก (Rest quality)', kind: 'enum', options: ASSET_REST_QUALITIES, nullable: true },
      { key: 'characteristics', label: 'ลักษณะ', kind: 'textarea' },
      { key: 'timeAndWeather', label: 'เวลาและอากาศ', kind: 'textarea' },
      { key: 'npcsAndBehavior', label: 'NPC และพฤติกรรม', kind: 'textarea' },
      { key: 'specialMechanics', label: 'กลไกพิเศษ', kind: 'textarea' },
      { key: 'tags', label: 'Tags', kind: 'tags' },
      { key: 'weatherVerbBoost', label: 'Weather verb boost', kind: 'textarea' },
      { key: 'connectsTo', label: 'เดินไปได้ (ชื่อสถานที่)', kind: 'tags' },
      { key: 'note', label: 'หมายเหตุ', kind: 'textarea' },
      extra,
    ],
    columns: [
      { key: 'name', label: 'ชื่อ' },
      { key: 'zone', label: 'โซน' },
      { key: 'safety', label: 'ความปลอดภัย' },
    ],
    blank: { zone: '', name: '', characteristics: '', timeAndWeather: '', npcsAndBehavior: '', specialMechanics: '', tags: [], weatherVerbBoost: '', connectsTo: [], safety: null, restQuality: null, note: '' },
    fallback: plain,
  },
  Start_Scenarios: {
    fields: [
      { key: 'name', label: 'ชื่อ', kind: 'text' },
      { key: 'tier', label: 'Tier', kind: 'text' },
      { key: 'rate', label: 'โอกาสสุ่มเจอ (%)', kind: 'number' },
      { key: 'zone', label: 'โซน', kind: 'text' },
      { key: 'location', label: 'สถานที่เริ่ม', kind: 'text' },
      { key: 'tags', label: 'Tags', kind: 'tags' },
      { key: 'startHp', label: 'HP เริ่มต้น', kind: 'number' },
      { key: 'maxHp', label: 'HP สูงสุด', kind: 'number' },
      { key: 'startStamina', label: 'Stamina เริ่มต้น', kind: 'number' },
      { key: 'startCoins', label: 'เหรียญเริ่มต้น', kind: 'number' },
      { key: 'startKarma', label: 'Karma เริ่มต้น', kind: 'number' },
      { key: 'initialTitle', label: 'ฉายาเริ่มต้น', kind: 'text' },
      { key: 'passiveText', label: 'Passive (ข้อความ)', kind: 'textarea' },
      { key: 'passive', label: 'Passive (JSON: verbTags, stat, value, condition)', kind: 'json' },
      { key: 'illness', label: 'โรคเรื้อรัง (JSON: stat, value)', kind: 'json' },
      { key: 'note', label: 'หมายเหตุ', kind: 'textarea' },
      extra,
    ],
    columns: [
      { key: 'name', label: 'ชื่อ' },
      { key: 'tier', label: 'ระดับ' },
      { key: 'rate', label: 'โอกาส %' },
    ],
    blank: {
      tier: '',
      rate: 0,
      zone: '',
      location: '',
      name: '',
      tags: [],
      startHp: 0,
      maxHp: 0,
      startStamina: 0,
      startCoins: 0,
      startKarma: 0,
      initialTitle: '',
      passiveText: '',
      passive: { verbTags: [], stat: null, value: null, condition: '' },
      illness: { stat: null, value: null },
      note: '',
    },
    fallback: plain,
  },
  System_Rules: {
    fields: [
      { key: 'name', label: 'ชื่อ', kind: 'text' },
      { key: 'category', label: 'หมวด', kind: 'text' },
      { key: 'parameters', label: 'Parameters', kind: 'textarea' },
      { key: 'mechanics', label: 'Mechanics', kind: 'textarea' },
      extra,
    ],
    columns: [
      { key: 'name', label: 'ชื่อ' },
      { key: 'category', label: 'หมวด' },
    ],
    blank: { category: '', name: '', parameters: '', mechanics: '' },
    fallback: plain,
  },
  World_Timeline: {
    fields: [
      { key: 'name', label: 'ชื่อ', kind: 'text' },
      { key: 'when', label: 'วัน / ช่วง (ข้อความ)', kind: 'text' },
      { key: 'day', label: 'วันที่ (1-12)', kind: 'number' },
      { key: 'periods', label: 'ช่วงเวลา', kind: 'set', options: ASSET_PERIODS },
      { key: 'location', label: 'สถานที่', kind: 'text' },
      { key: 'interventionEffects', label: 'ผลเมื่อเข้าแทรกแซง', kind: 'textarea' },
      { key: 'driftIfIgnored', label: 'ผลเมื่อปล่อยผ่าน', kind: 'textarea' },
      { key: 'foreshadowing', label: 'ลางบอกเหตุ', kind: 'textarea' },
      extra,
    ],
    columns: [
      { key: 'name', label: 'ชื่อ' },
      { key: 'day', label: 'วัน' },
      { key: 'periods', label: 'ช่วง' },
    ],
    blank: { when: '', day: 1, periods: [], name: '', location: '', interventionEffects: '', driftIfIgnored: '', foreshadowing: '' },
    fallback: plain,
  },
  NPC_Schedule: {
    fields: [
      { key: 'npc', label: 'NPC', kind: 'text' },
      { key: 'location', label: 'สถานที่', kind: 'text' },
      { key: 'periods', label: 'ช่วงเวลา (ไม่เลือก = ทุกช่วง)', kind: 'set', options: ASSET_PERIODS },
      { key: 'weathers', label: 'อากาศ (ไม่เลือก = ทุกอากาศ)', kind: 'set', options: ASSET_WEATHERS },
      { key: 'condition', label: 'เงื่อนไข', kind: 'text' },
      { key: 'note', label: 'หมายเหตุ', kind: 'text' },
      extra,
    ],
    columns: [
      { key: 'title', label: 'NPC @ สถานที่' },
      { key: 'periods', label: 'ช่วง' },
      { key: 'weathers', label: 'อากาศ' },
    ],
    blank: { npc: '', location: '', periods: [], weathers: [], condition: '', note: '' },
    fallback: plain,
    title: (r) => `${String(r.npc ?? '')} @ ${String(r.location ?? '')}`,
    copy: (r) => structuredClone(r),
  },
  Day10_Strategies: {
    fields: [
      { key: 'name', label: 'ชื่อ', kind: 'text' },
      { key: 'id', label: 'รหัส (Strategy_ID)', kind: 'text' },
      { key: 'status', label: 'สถานะ', kind: 'text' },
      { key: 'karmaAlignments', label: 'Karma alignment', kind: 'set', options: ASSET_ALIGNMENTS },
      { key: 'karmaCondition', label: 'เงื่อนไข Karma', kind: 'textarea' },
      { key: 'requiredSkills', label: 'Skill ที่ต้องมี', kind: 'textarea' },
      { key: 'requiredItems', label: 'Item ที่ต้องมี', kind: 'textarea' },
      { key: 'requiredNpcs', label: 'NPC ที่ต้องมี', kind: 'textarea' },
      { key: 'day1Modifier', label: 'ตัวปรับวันที่ 1', kind: 'textarea' },
      { key: 'day5Modifier', label: 'ตัวปรับวันที่ 5', kind: 'textarea' },
      { key: 'day7Condition', label: 'เงื่อนไขวันที่ 7', kind: 'textarea' },
      { key: 'location', label: 'สถานที่', kind: 'text' },
      { key: 'night10Actions', label: 'การกระทำคืนที่ 10', kind: 'textarea' },
      { key: 'dc', label: 'DC', kind: 'text' },
      { key: 'bonus', label: 'โบนัส', kind: 'text' },
      { key: 'matchVerbTags', label: 'Verb tags', kind: 'tags' },
      { key: 'matchTargetTags', label: 'Target tags', kind: 'tags' },
      { key: 'effects', label: 'Effects', kind: 'effects' },
      { key: 'successEffect', label: 'ผลเมื่อสำเร็จ', kind: 'textarea' },
      { key: 'failureEffect', label: 'ผลเมื่อล้มเหลว', kind: 'textarea' },
      { key: 'endingLink', label: 'ฉากจบที่เชื่อม', kind: 'text' },
      { key: 'note', label: 'หมายเหตุ', kind: 'textarea' },
      extra,
    ],
    columns: [
      { key: 'name', label: 'ชื่อ' },
      { key: 'id', label: 'รหัส' },
      { key: 'status', label: 'สถานะ' },
    ],
    blank: {
      status: '',
      id: '',
      name: '',
      karmaAlignments: [],
      karmaCondition: '',
      requiredSkills: '',
      requiredItems: '',
      requiredNpcs: '',
      day1Modifier: '',
      day5Modifier: '',
      day7Condition: '',
      location: '',
      night10Actions: '',
      dc: '',
      bonus: '',
      matchVerbTags: [],
      matchTargetTags: [],
      effects: [],
      successEffect: '',
      failureEffect: '',
      endingLink: '',
      note: '',
    },
    fallback: plain,
  },
  Server_Lines: {
    fields: [
      { key: 'situation', label: 'สถานการณ์', kind: 'enum', options: ASSET_SITUATIONS },
      { key: 'text', label: 'ข้อความ (ใส่ {ช่อง} ได้ตามสถานการณ์)', kind: 'textarea' },
    ],
    columns: [
      { key: 'title', label: 'ข้อความ' },
      { key: 'situation', label: 'สถานการณ์' },
    ],
    blank: { situation: ASSET_SITUATIONS[0], text: '' },
    fallback: plain,
    title: (r) => String(r.text ?? ''),
    copy: (r) => structuredClone(r),
  },
  Appearance_Options: {
    fields: [
      { key: 'category', label: 'หมวด', kind: 'enum', options: APPEARANCE_CATEGORIES },
      { key: 'id', label: 'id (a-z 0-9 -)', kind: 'text' },
      { key: 'label', label: 'ชื่อที่แสดง', kind: 'text' },
      { key: 'hidden', label: 'ซ่อน (ไม่ให้ตัวละครใหม่เลือก)', kind: 'bool' },
    ],
    columns: [
      { key: 'title', label: 'ชื่อที่แสดง' },
      { key: 'category', label: 'หมวด' },
      { key: 'id', label: 'รหัส' },
    ],
    blank: { category: APPEARANCE_CATEGORIES[0], id: '', label: '' },
    fallback: plain,
    title: (r) => String(r.label ?? ''),
    copy: (r) => ({ ...structuredClone(r), id: `${String(r.id ?? '')}-copy`, label: `${String(r.label ?? '')} (สำเนา)` }),
  },
  Personality_Options: {
    fields: [
      { key: 'category', label: 'หมวด (trait=นิสัยหลัก fear=สิ่งที่กลัว goal=เป้าหมาย quirk=นิสัยแปลก)', kind: 'enum', options: PERSONALITY_CATEGORIES },
      { key: 'id', label: 'id (a-z 0-9 -)', kind: 'text' },
      { key: 'text', label: 'ข้อความ (≤120 ตัว)', kind: 'textarea' },
      { key: 'hidden', label: 'ซ่อน (ไม่ให้สุ่ม)', kind: 'bool' },
    ],
    columns: [
      { key: 'title', label: 'ข้อความ' },
      { key: 'category', label: 'หมวด' },
      { key: 'id', label: 'รหัส' },
    ],
    blank: { category: PERSONALITY_CATEGORIES[0], id: '', text: '' },
    fallback: plain,
    title: (r) => String(r.text ?? ''),
    copy: (r) => ({ ...structuredClone(r), id: `${String(r.id ?? '')}-copy`, text: `${String(r.text ?? '')} (สำเนา)` }),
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
