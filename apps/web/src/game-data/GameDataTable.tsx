import { ASSET_EFFECT_TYPES, ASSET_STATS, type IconRef } from '@isekai/protocol';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { asList, problemAt } from '../GameDataForm.tsx';
import { Button, EmptyState, Field, GameIcon, IconPicker, Panel } from '../ui/index.ts';
import { iconSource } from '../ui/GameIcon.tsx';
import { useCompact } from '../play/chat/useCompact.ts';
import { ResponsiveTable } from '../ui/ResponsiveTable.tsx';
import { ConfirmDialog } from '../ui/ConfirmDialog.tsx';
import { COUNTED_UNITS, DURATION_UNITS, type Row, type TableField, type TableSet } from './table-sets.ts';

type Problems = Readonly<Record<string, string>>;
const isRow = (v: unknown): v is Row => typeof v === 'object' && v !== null && !Array.isArray(v);
const nameOf = (row: Row) => (typeof row.name === 'string' ? row.name : '');

/** A number typed as text: the draft keeps "-" or "1." while typing; a whole value goes to the row. `optional`: empty = no value. */
function NumInput({ value, onChange, optional = false, ...input }: { value: number | undefined; onChange: (v: number | undefined) => void; optional?: boolean; id: string; 'aria-invalid': 'true' | 'false'; 'aria-describedby': string | undefined }) {
  const [draft, setDraft] = useState(value === undefined ? '' : String(value));
  useEffect(() => {
    if ((draft.trim() === '' ? undefined : Number(draft)) !== value) setDraft(value === undefined ? '' : String(value));
  }, [value]);
  return (
    <input
      {...input}
      type="number"
      inputMode="decimal"
      value={draft}
      onChange={(e) => {
        setDraft(e.target.value);
        if (e.target.value.trim() === '') return optional ? onChange(undefined) : undefined;
        const n = Number(e.target.value);
        if (Number.isFinite(n)) onChange(n);
      }}
    />
  );
}

/** One field as JSON text (extra, passive…): the draft keeps what is typed; a row gets the value only while it parses. Empty = no value. */
function JsonInput({ value, error, onChange, ...input }: { value: unknown; error: string | undefined; onChange: (v: unknown) => void; id: string; 'aria-invalid': 'true' | 'false'; 'aria-describedby': string | undefined }) {
  const show = (v: unknown) => (v === undefined ? '' : JSON.stringify(v, null, 2));
  const [draft, setDraft] = useState(show(value));
  const [bad, setBad] = useState<string>();
  return (
    <>
      <textarea
        {...input}
        rows={4}
        spellCheck={false}
        value={draft}
        aria-invalid={bad || error ? 'true' : 'false'}
        onChange={(e) => {
          setDraft(e.target.value);
          if (e.target.value.trim() === '') return (setBad(undefined), onChange(undefined));
          try {
            const parsedValue: unknown = JSON.parse(e.target.value);
            setBad(undefined);
            onChange(parsedValue);
          } catch {
            setBad('JSON ไม่ถูกต้อง ยังไม่ได้เก็บค่านี้');
          }
        }}
      />
      {bad && <p className="field-error" role="alert">{bad}</p>}
    </>
  );
}

function SetInput({ legend, options, value, onChange }: { legend: string; options: readonly string[]; value: string[]; onChange: (v: string[]) => void }) {
  return (
    <fieldset className="gdata__field">
      <legend>{legend}</legend>
      <div className="gdata__checks">
        {options.map((o) => (
          <label key={o} className="gdata__check">
            <input type="checkbox" checked={value.includes(o)} onChange={(e) => onChange(options.filter((x) => (x === o ? e.target.checked : value.includes(x))))} />
            {o}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** Tags as chips: Enter or comma adds the typed one, × takes one away. */
function TagsInput({ legend, value, error, onChange }: { legend: string; value: string[]; error: string | undefined; onChange: (v: string[]) => void }) {
  const [draft, setDraft] = useState('');
  const add = () => {
    const tag = draft.trim();
    if (tag && !value.includes(tag)) onChange([...value, tag]);
    setDraft('');
  };
  return (
    <fieldset className="gdata__field">
      <legend>{legend}</legend>
      <ul className="gdata-chips">
        {value.map((t) => (
          <li key={t} className="gdata-chip">
            {t}
            <button type="button" aria-label={`ลบ ${t}`} onClick={() => onChange(value.filter((x) => x !== t))}>
              ×
            </button>
          </li>
        ))}
      </ul>
      <input
        aria-label={`เพิ่ม ${legend}`}
        placeholder="พิมพ์แล้วกด Enter"
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={add}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ',') {
            e.preventDefault();
            add();
          }
        }}
      />
      {error && <p className="field-error" role="alert">{error}</p>}
    </fieldset>
  );
}

function EffectsInput({ id, at, value, problems, onChange }: { id: string; at: string; value: unknown; problems: Problems; onChange: (v: Row[]) => void }) {
  const list = Array.isArray(value) ? value.filter(isRow) : [];
  const edit = (j: number, patch: Row) => onChange(list.map((e, k) => (k === j ? { ...e, ...patch } : e)));
  const setUnit = (j: number, unit: string) => {
    const old = isRow(list[j]!.duration) ? list[j]!.duration : {};
    edit(j, { duration: COUNTED_UNITS.includes(unit) && 'count' in old ? { unit, count: old.count } : { unit } });
  };
  const setCount = (j: number, count: number | undefined) => {
    const old = isRow(list[j]!.duration) ? list[j]!.duration : {};
    edit(j, { duration: count === undefined ? { unit: old.unit } : { unit: old.unit, count } });
  };
  return (
    <div className="gdata__effects">
      {list.map((effect, j) => {
        const e = `${id}-e${j}`;
        const path = `${at}[${j}]`;
        const duration = isRow(effect.duration) ? effect.duration : {};
        const unit = String(duration.unit ?? '');
        return (
          <fieldset key={j} className="gdata__record">
            <legend>Effect {j + 1}</legend>
            <Field id={`${e}-type`} label="ชนิด" error={problemAt(problems, `${path}.type`)}>
              {(c) => (
                <select {...c} value={String(effect.type ?? '')} onChange={(ev) => edit(j, { type: ev.target.value })}>
                  {(ASSET_EFFECT_TYPES as readonly string[]).includes(String(effect.type)) ? null : <option value={String(effect.type ?? '')}>{String(effect.type ?? '')}</option>}
                  {ASSET_EFFECT_TYPES.map((t) => (
                    <option key={t}>{t}</option>
                  ))}
                </select>
              )}
            </Field>
            <SetInput legend="Stats" options={ASSET_STATS} value={asList(effect.stats)} onChange={(stats) => edit(j, { stats })} />
            <Field id={`${e}-value`} label="ค่า" error={problemAt(problems, `${path}.value`)}>
              {(c) => <NumInput {...c} value={typeof effect.value === 'number' ? effect.value : undefined} onChange={(v) => v !== undefined && edit(j, { value: v })} />}
            </Field>
            <Field id={`${e}-unit`} label="ระยะเวลา" error={problems[`${path}.duration`]}>
              {(c) => (
                <select {...c} value={unit} onChange={(ev) => setUnit(j, ev.target.value)}>
                  {DURATION_UNITS.includes(unit as (typeof DURATION_UNITS)[number]) ? null : <option value={unit}>{unit}</option>}
                  {DURATION_UNITS.map((u) => (
                    <option key={u}>{u}</option>
                  ))}
                </select>
              )}
            </Field>
            {COUNTED_UNITS.includes(unit) && (
              <Field id={`${e}-count`} label="จำนวน" error={problemAt(problems, `${path}.duration.count`)}>
                {(c) => <NumInput {...c} optional value={typeof duration.count === 'number' ? duration.count : undefined} onChange={(v) => setCount(j, v)} />}
              </Field>
            )}
            <Button onClick={() => onChange(list.filter((_, k) => k !== j))}>ลบ Effect {j + 1}</Button>
          </fieldset>
        );
      })}
      <Button onClick={() => onChange([...list, { type: ASSET_EFFECT_TYPES[0], stats: [], value: 0, duration: { unit: 'instant' } }])}>เพิ่ม Effect</Button>
    </div>
  );
}

function FieldInput({ field, row, at, id, problems, set, connection, onChange }: { field: TableField; row: Row; at: string; id: string; problems: Problems; set: TableSet; connection: { apiBaseUrl: string; token: string }; onChange: (v: unknown) => void }) {
  const value = row[field.key];
  const error = problemAt(problems, `${at}.${field.key}`);
  const text = typeof value === 'string' ? value : '';
  switch (field.kind) {
    case 'text':
      return <Field id={id} label={field.label} error={error}>{(c) => <input {...c} value={text} onChange={(e) => onChange(e.target.value)} />}</Field>;
    case 'textarea':
      return <Field id={id} label={field.label} error={error}>{(c) => <textarea {...c} rows={3} value={text} onChange={(e) => onChange(e.target.value)} />}</Field>;
    case 'number':
      return <Field id={id} label={field.label} error={error}>{(c) => <NumInput {...c} value={typeof value === 'number' ? value : undefined} onChange={(v) => v !== undefined && onChange(v)} />}</Field>;
    case 'enum': {
      const options = field.options ?? [];
      return (
        <Field id={id} label={field.label} error={error}>
          {(c) => (
            <select {...c} value={value === null ? '' : text} onChange={(e) => onChange(e.target.value === '' && field.nullable ? null : e.target.value)}>
              {field.nullable && <option value="">ไม่ระบุ</option>}
              {options.includes(text) || text === '' ? null : <option value={text}>{text}</option>}
              {options.map((o) => (
                <option key={o}>{o}</option>
              ))}
            </select>
          )}
        </Field>
      );
    }
    case 'json':
      return <Field id={id} label={field.label} error={error}>{(c) => <JsonInput {...c} value={value} error={error} onChange={onChange} />}</Field>;
    case 'bool':
      return (
        <label className="gdata__check">
          <input type="checkbox" checked={value === true} onChange={(e) => onChange(e.target.checked ? true : undefined)} />
          {field.label}
        </label>
      );
    case 'set':
      return <SetInput legend={field.label} options={field.options ?? []} value={asList(value)} onChange={onChange} />;
    case 'tags':
      return <TagsInput legend={field.label} value={asList(value)} error={error} onChange={onChange} />;
    case 'effects':
      return (
        <fieldset className="gdata__field">
          <legend>{field.label}</legend>
          <EffectsInput id={id} at={`${at}.${field.key}`} value={value} problems={problems} onChange={onChange} />
        </fieldset>
      );
    case 'icon':
      return (
        <fieldset className="gdata__field">
          <legend>{field.label}</legend>
          <IconPicker {...connection} value={value as IconRef | undefined} fallback={set.fallback(row)} art={set.art?.(row) ?? undefined} onChange={onChange} />
          <p className="gdata-table__source" data-testid="icon-source">{iconSource(value as IconRef | undefined, set.fallback(row), set.art?.(row))}</p>
          {error && <p className="field-error" role="alert">{error}</p>}
        </fieldset>
      );
  }
}

/**
 * ISK-122: any TableSet as a searchable table; a row opens in a form (full page on a phone, a side panel on a desktop).
 * The rows live in the editor's JSON text, so the JSON tab, save, undo and import stay the editor's.
 */
export function GameDataTable({ name, set, rows, problems, serverFields, connection, onChange, saveButton }: { name: string; set: TableSet; rows: Row[]; problems: Problems; serverFields: Problems | undefined; connection: { apiBaseUrl: string; token: string }; onChange: (rows: Row[]) => void; /** The editor's one save button: it sits at the foot of the form, or under the hint when no row is open. */ saveButton?: ReactNode }) {
  const id = useId();
  const cards = useCompact();
  const [open, setOpen] = useState<number>();
  const [query, setQuery] = useState('');
  const [deleting, setDeleting] = useState<number>();
  const backTo = useRef<number | undefined>(undefined);

  // "กลับ" on a phone: the list is back, so put focus on the row that was open
  useEffect(() => {
    if (open !== undefined || backTo.current === undefined) return;
    document.getElementById(`${id}-open-${backTo.current}`)?.focus();
    backTo.current = undefined;
  }, [open, id]);

  // a save the server refused: show the first wrong row's form so the message sits by its field
  useEffect(() => {
    const first = serverFields && Object.keys(serverFields).map((k) => /^\[(\d+)\]/.exec(k)).find(Boolean);
    if (first) openRow(Number(first[1]));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only a new server answer opens a row
  }, [serverFields]);

  /** What the open row looked like when its form opened (`row` undefined = it was just added), for "ยกเลิก". */
  const snap = useRef<{ i: number; row: Row | undefined }>(undefined);
  const openRow = (i: number) => {
    snap.current = { i, row: structuredClone(rows[i]) };
    setOpen(i);
  };
  const add = () => {
    onChange([...rows, { ...set.blank }]);
    snap.current = { i: rows.length, row: undefined };
    setOpen(rows.length);
  };
  const cancel = () => {
    const s = snap.current;
    if (open !== undefined && s?.i === open) onChange(s.row ? rows.map((r, j) => (j === open ? s.row! : r)) : rows.filter((_, j) => j !== open));
    backTo.current = open;
    setOpen(undefined);
  };
  const titleOf = (row: Row) => set.title?.(row) ?? nameOf(row);
  const copy = (i: number) => {
    const row = rows[i]!;
    const clone = set.copy?.(row) ?? { ...structuredClone(row), name: `${nameOf(row)} (สำเนา)` };
    onChange([...rows.slice(0, i + 1), clone, ...rows.slice(i + 1)]);
    setOpen(undefined);
  };
  const q = query.trim().toLowerCase();
  const shown = rows.map((row, i) => ({ row, i })).filter(({ row }) => titleOf(row).toLowerCase().includes(q));
  const current = open === undefined ? undefined : rows[open];

  if (rows.length === 0) {
    return (
      <>
        <EmptyState title="ชุดนี้ยังไม่มีแถว" action={<Button variant="primary" onClick={add}>เพิ่มแถว</Button>}>กดเพิ่มแถวเพื่อเริ่มต้น</EmptyState>
        {saveButton}
      </>
    );
  }
  return (
    <div className={current ? 'gdata-table gdata-table--open' : 'gdata-table'}>
      {!(cards && current) && (
      <div className="gdata-table__list">
        <div className="gdata-table__bar">
          <input type="search" aria-label="ค้นหาชื่อ" placeholder="ค้นหาชื่อ" value={query} onChange={(e) => setQuery(e.target.value)} />
          <Button variant="primary" aria-label="เพิ่มแถว" onClick={add}>+ เพิ่ม</Button>
        </div>
        {shown.length === 0 ? (
          <p>ไม่พบแถวที่ค้น</p>
        ) : cards ? (
          // M3: one button per row (icon, name, kind, rank); copy and delete live in the form head
          <ul className="gdata-cards" aria-label={`ตาราง ${name}`}>
            {shown.map(({ row, i }) => {
              const kind = row.category ?? row.kind;
              return (
                <li key={i}>
                  <button type="button" id={`${id}-open-${i}`} className="gdata-cards__item" aria-label={titleOf(row)} onClick={() => openRow(i)}>
                    <GameIcon icon={(row.icon as IconRef | undefined) ?? set.fallback(row)} label={titleOf(row)} size={44} fallback={set.fallback(row)} art={set.art?.(row) ?? undefined} />
                    <span className="gdata-cards__name">{titleOf(row)}</span>
                    {typeof kind === 'string' && kind && <span className="gdata-table__badge">{kind}</span>}
                    {row.rank !== undefined && row.rank !== '' && <span className="gdata-table__rank">{String(row.rank)}</span>}
                  </button>
                </li>
              );
            })}
          </ul>
        ) : (
          <ResponsiveTable
            label={`ตาราง ${name}`}
            empty="ไม่พบแถวที่ค้น"
            columns={set.columns.map((c) => ({ key: c.key, header: c.label, rowHeader: c.key === 'name' || c.key === 'title' }))}
            rows={shown.map(({ row, i }) =>
              Object.fromEntries(
                set.columns.map((c) => [
                  c.key,
                  c.key === 'icon' ? (
                    <GameIcon icon={(row.icon as IconRef | undefined) ?? set.fallback(row)} label={titleOf(row)} size={28} fallback={set.fallback(row)} art={set.art?.(row) ?? undefined} />
                  ) : c.key === 'name' || c.key === 'title' ? (
                    <>
                      <button type="button" id={`${id}-open-${i}`} className="gdata-table__open" aria-current={open === i ? 'true' : undefined} onClick={() => openRow(i)}>{titleOf(row)}</button>
                      {set.sub?.(row) && <span className="gdata-table__sub">{set.sub(row)}</span>}
                    </>
                  ) : c.key === 'category' || c.key === 'kind' ? (
                    typeof row[c.key] === 'string' && row[c.key] ? <span className="gdata-table__badge">{String(row[c.key])}</span> : ''
                  ) : c.key === 'rank' ? (
                    <span className="gdata-table__rank">{String(row.rank ?? '')}</span>
                  ) : Array.isArray(row[c.key]) ? (
                    (row[c.key] as unknown[]).join(', ') || '-'
                  ) : (
                    String(row[c.key] ?? '')
                  ),
                ]),
              ),
            )}
          />
        )}
      </div>
      )}
      {current && open !== undefined && (
        <Panel title={`แก้แถว: ${titleOf(current).replace(/^ @ $/, '') || '(แถวใหม่)'}`} className="gdata-table__form">
          {cards && <Button onClick={() => { backTo.current = open; setOpen(undefined); }}>กลับ</Button>}
          <div className="gdata-table__head">
            <span aria-hidden="true">
              <GameIcon icon={(current.icon as IconRef | undefined) ?? set.fallback(current)} label={titleOf(current)} size={44} fallback={set.fallback(current)} art={set.art?.(current) ?? undefined} />
            </span>
            <h3>{titleOf(current).replace(/^ @ $/, '') || '(แถวใหม่)'}</h3>
            <div className="gdata-table__actions">
              <Button aria-label={`ทำสำเนา ${titleOf(current)}`} onClick={() => copy(open)}>สำเนา</Button>
              <Button variant="danger" aria-label={`ลบ ${titleOf(current)}`} onClick={() => setDeleting(open)}>ลบ</Button>
            </div>
          </div>
          {set.fields.map((field) => (
            <FieldInput
              key={`${open}-${field.key}`}
              field={field}
              row={current}
              at={`[${open}]`}
              id={`${id}-${open}-${field.key}`}
              problems={problems}
              set={set}
              connection={connection}
              onChange={(v) => onChange(rows.map((r, j) => (j === open ? (v === undefined ? omit(r, field.key) : { ...r, [field.key]: v }) : r)))}
            />
          ))}
          <div className="gdata-table__foot">
            {saveButton}
            <Button onClick={cancel}>ยกเลิก</Button>
          </div>
        </Panel>
      )}
      {!current && (
        <div className="gdata-table__empty">
          <p>{cards ? 'แตะแถวเพื่อแก้' : 'เลือกแถวทางซ้ายเพื่อแก้'}</p>
          {saveButton}
        </div>
      )}
      {deleting !== undefined && rows[deleting] && (
        <ConfirmDialog
          title="ลบแถวนี้?"
          confirmLabel="ลบ"
          cancelLabel="ยกเลิก"
          onCancel={() => setDeleting(undefined)}
          onConfirm={() => {
            onChange(rows.filter((_, j) => j !== deleting));
            setDeleting(undefined);
            setOpen(undefined);
          }}
        >
          ลบ “{titleOf(rows[deleting]!)}” ออกจากชุด จะหายจริงเมื่อกดบันทึก
        </ConfirmDialog>
      )}
    </div>
  );
}

function omit(row: Row, key: string): Row {
  const { [key]: _gone, ...rest } = row;
  return rest;
}
