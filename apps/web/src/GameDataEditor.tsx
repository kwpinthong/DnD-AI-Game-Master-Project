import type { GameDataAuditEntry, GameDataImportPreviewResponse, GameDataSetSummary } from '@isekai/protocol';
import { useEffect, useRef, useState } from 'react';
import {
  fetchGameDataAssetFile,
  fetchGameDataAudit,
  fetchGameDataExport,
  fetchGameDataList,
  fetchGameDataSet,
  saveGameDataSet,
  undoGameDataSet,
  type AdminResult,
} from './admin-api.ts';
import { useCompact } from './play/chat/useCompact.ts';
import { GameDataTable } from './game-data/GameDataTable.tsx';
import { durationProblems, SET_LABELS, TABLE_SETS } from './game-data/table-sets.ts';
import { memoryOf, memoryProblems, PlayerMemoryForm } from './PlayerMemoryForm.tsx';
import { ConfirmDialog } from './ui/ConfirmDialog.tsx';
import { Button } from './ui/index.ts';
import { playerMemoryText } from './ui/strings.ts';
import { VoiceForm, voiceOf } from './VoiceForm.tsx';

/**
 * GEN-147: the server owner's game data editor at <web>/admin. Plain on purpose: a list of the data sets, one
 * set's JSON in a text box, and the server checks a save with the asset loader's schemas (it answers the wrong
 * fields; nothing changes then). Every save is backed up and logged on the server; undo takes back the latest.
 */

const pretty = (value: unknown) => JSON.stringify(value, null, 2);

function parsed(text: string): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return undefined;
  }
}

/** The JSON text as a list of records, or undefined when it is not one (then only the raw JSON box is shown). */
function recordsOf(text: string): Record<string, unknown>[] | undefined {
  const value = parsed(text);
  return Array.isArray(value) && value.every((r) => typeof r === 'object' && r !== null && !Array.isArray(r)) ? (value as Record<string, unknown>[]) : undefined;
}

/** GEN-192: names of the counts an object set sends instead of rows. */
const PART_LABELS: Readonly<Record<string, string>> = { forbidden: 'กฎ', npcs: 'NPC' };
const countOf = (s: GameDataSetSummary) =>
  s.parts
    ? Object.entries(s.parts)
        .map(([k, n]) => `${PART_LABELS[k] ?? k} ${n}`)
        .join(' · ')
    : String(s.records);
const when = (iso: string) => new Date(iso).toLocaleString('th-TH', { hour12: false });

type Problem = { message: string; fields?: Record<string, string> };

function Changes({ changes }: { changes: GameDataAuditEntry['changes'] }) {
  return changes.map((c) => (
    <div key={c.index}>
      <p>แถว {c.index + 1}</p>
      <pre>เดิม: {pretty(c.old)}</pre>
      <pre>ใหม่: {pretty(c.new)}</pre>
    </div>
  ));
}

export function GameDataEditor({ apiBaseUrl, token, onForbidden }: { apiBaseUrl: string; token: string; onForbidden: (message: string) => void }) {
  const compact = useCompact();
  const [sets, setSets] = useState<GameDataSetSummary[]>();
  const [audit, setAudit] = useState<GameDataAuditEntry[]>([]);
  const [selected, setSelected] = useState<GameDataSetSummary>();
  const [text, setText] = useState('');
  /** ISK-122: the text as last loaded / saved; `text` differing from it = unsaved edits. */
  const [savedText, setSavedText] = useState('');
  const [tab, setTab] = useState<'table' | 'json'>('table');
  /** A set the admin clicked while edits were unsaved, waiting for the confirm. */
  const [switchTo, setSwitchTo] = useState<string>();
  /** The load that failed, run again by "ลองใหม่". */
  const [retry, setRetry] = useState<() => void>();
  const [problem, setProblem] = useState<Problem>();
  const [status, setStatus] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [tools, setTools] = useState(false);
  /** GEN-173: the asset file waiting for the admin's confirm. */
  const [incoming, setIncoming] = useState<GameDataImportPreviewResponse>();
  const onForbiddenRef = useRef(onForbidden);
  onForbiddenRef.current = onForbidden;

  /** The data of an ok answer; a 403 signs out, another error shows. */
  function take<T>(result: AdminResult<T>): T | undefined {
    if (result.kind === 'ok') return result.data;
    if (result.kind === 'forbidden') onForbiddenRef.current(result.message);
    else setProblem({ message: result.message, ...(result.fields ? { fields: result.fields } : {}) });
    return undefined;
  }

  async function refreshLists() {
    const [list, log] = await Promise.all([fetchGameDataList(apiBaseUrl, token), fetchGameDataAudit(apiBaseUrl, token)]);
    const l = take(list);
    if (l) setSets(l.sets);
    setRetry(
      l
        ? undefined
        : () => () => {
            setProblem(undefined);
            void refreshLists();
          },
    );
    const a = take(log);
    if (a) setAudit(a.entries);
  }

  useEffect(() => {
    void refreshLists(); // once per token
  }, [apiBaseUrl, token]);

  const dirty = selected !== undefined && text !== savedText;
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  async function run(work: () => Promise<{ set: GameDataSetSummary; value: unknown } | undefined>, done?: string) {
    setBusy(true);
    setProblem(undefined);
    setStatus(undefined);
    setIncoming(undefined);
    const shown = await work();
    setBusy(false);
    if (!shown) return;
    setSelected(shown.set);
    setText(pretty(shown.value));
    setSavedText(pretty(shown.value));
    if (done) setStatus(done);
    await refreshLists();
  }

  const open = (name: string) => {
    setSwitchTo(undefined);
    setTab('table');
    return run(async () => {
      const shown = take(await fetchGameDataSet(apiBaseUrl, token, name));
      setRetry(shown ? undefined : () => () => void open(name));
      return shown;
    });
  };
  const choose = (name: string) => (dirty ? setSwitchTo(name) : void open(name));

  function save() {
    if (!selected) return;
    let value: unknown;
    try {
      value = JSON.parse(text);
    } catch (error) {
      setStatus(undefined);
      setProblem({ message: `JSON ไม่ถูกต้อง ยังไม่ได้ส่ง: ${error instanceof Error ? error.message : String(error)}` });
      return;
    }
    // ISK-099: a ceiling out of range / not a whole number is shown at its box and never sent
    const memoryValue = selected.name === 'Player_Memory' ? memoryOf(value) : undefined;
    if (memoryValue && Object.keys(memoryProblems(memoryValue)).length > 0) {
      setStatus(undefined);
      setProblem({ message: playerMemoryText.settings.notSent });
      return;
    }
    void run(async () => take(await saveGameDataSet(apiBaseUrl, token, selected.name, value)), 'บันทึกแล้ว');
  }

  async function previewImport() {
    if (!selected) return;
    setBusy(true);
    setProblem(undefined);
    setStatus(undefined);
    setIncoming(take(await fetchGameDataAssetFile(apiBaseUrl, token, selected.name)));
    setBusy(false);
  }

  const confirmImport = () =>
    incoming && void run(async () => take(await saveGameDataSet(apiBaseUrl, token, incoming.set.name, incoming.value)), 'นำเข้าจากไฟล์แล้ว');

  const undo = () => selected && void run(async () => take(await undoGameDataSet(apiBaseUrl, token, selected.name)), 'ย้อนแล้ว');

  async function exportAll() {
    setProblem(undefined);
    const data = take(await fetchGameDataExport(apiBaseUrl, token));
    if (!data) return;
    const url = URL.createObjectURL(new Blob([pretty(data)], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `isekai-game-data-${data.exportedAt.replace(/[:.]/g, '-')}.json`;
    link.click();
    URL.revokeObjectURL(url);
  }

  // ISK-122/123: every list set is a table + form over the same JSON text (the raw JSON stays one tab away).
  // GEN-192: Voice (one object) gets its own form the same way.
  const isVoice = selected?.name === 'Voice';
  const tableSet = selected && TABLE_SETS[selected.name];
  const formRows = tableSet ? recordsOf(text) : undefined;
  const clientProblems = tableSet && formRows ? durationProblems(formRows) : {};
  const voice = isVoice ? voiceOf(parsed(text)) : undefined;
  const isMemory = selected?.name === 'Player_Memory';
  const memory = isMemory ? memoryOf(parsed(text)) : undefined;
  const jsonBox = selected && (
    <label>
      JSON ของ {selected.name}
      <textarea value={text} onChange={(e) => setText(e.target.value)} spellCheck={false} rows={24} />
    </label>
  );

  const saveInTable = !!tableSet && tab === 'table' && !!formRows;
  const saveButton = (
    <button type="button" disabled={busy || (tab === 'table' && Object.keys(clientProblems).length > 0)} onClick={save}>
      บันทึก
    </button>
  );

  const moreTools = (
    <>
      <button type="button" className="gdata__more" aria-expanded={tools} onClick={() => setTools(!tools)}>
        เครื่องมือเพิ่มเติม
      </button>
      {tools && (
        <>
          <div className="gdata__actions">
            <button type="button" onClick={() => void exportAll()}>
              export JSON (backup)
            </button>
            {selected && (
              <>
                <button type="button" disabled={busy || !selected.canUndo} onClick={undo}>
                  ย้อนการแก้ล่าสุด (undo)
                </button>
                <button type="button" disabled={busy} onClick={() => void previewImport()}>
                  นำเข้าจากไฟล์
                </button>
              </>
            )}
          </div>
          <section aria-label="ประวัติการแก้">
            <h3>ประวัติการแก้</h3>
            {audit.length === 0 ? (
              <p>ยังไม่มีการแก้</p>
            ) : (
              <ul className="gdata__audit">
                {audit.map((e) => (
                  <li key={e.id}>
                    <details>
                      <summary>
                        {when(e.at)} · {e.name} · {e.action === 'edit' ? 'แก้' : 'ย้อน'} · {e.changes.length} แถวที่เปลี่ยน
                      </summary>
                      <Changes changes={e.changes} />
                      <p>backup: {e.backupFile}</p>
                    </details>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
    </>
  );

  return (
    <div className="gdata">
      <p className="lib__owner">
        ข้อมูลเกมทั้งหมดอยู่ใน DB: แก้แล้วมีผลกับเกมใหม่ทันทีและเกมที่เล่นอยู่ตั้งแต่เทิร์นถัดไป ทุกการบันทึกมี backup และบันทึกประวัติ
        (ไฟล์ใน apps/server/assets ใช้แค่ตั้งต้นครั้งแรก)
      </p>
      {sets === undefined ? (
        <p role="status">{retry ? 'โหลดข้อมูลไม่ได้' : 'กำลังโหลด…'}</p>
      ) : (
        compact ? (
          <select className="gdata__select" aria-label="ชุดข้อมูลเกม" value={selected?.name ?? ''} onChange={(e) => e.target.value && choose(e.target.value)}>
            <option value="">เลือกชุดข้อมูล</option>
            {sets.map((s) => (
              <option key={s.name} value={s.name}>
                {SET_LABELS[s.name] ?? s.name} ({countOf(s)})
              </option>
            ))}
          </select>
        ) : (
        <nav className="gdata__sets" aria-label="ชุดข้อมูลเกม">
          {sets.map((s) => (
            <button key={s.name} type="button" aria-pressed={selected?.name === s.name} onClick={() => choose(s.name)}>
              {SET_LABELS[s.name] ?? s.name} <span className="gdata__count">{countOf(s)}</span>
            </button>
          ))}
        </nav>
        )
      )}
      {sets
        ?.filter((s) => s.fallback)
        .map((s) => (
          <div key={s.name} role="alert" aria-label={`${s.name}: ใช้ไฟล์ asset แทน`} className="gdata__problem">
            <p>
              {s.name}: ค่าใน DB ไม่ผ่าน schema ใหม่ ตอนนี้ server ใช้ไฟล์ {s.file} แทน (ค่าใน DB ยังอยู่) แก้ช่องด้านล่างแล้วบันทึก หรือนำเข้าจากไฟล์
            </p>
            <ul>
              {Object.entries(s.fallback!.fields).map(([field, message]) => (
                <li key={field}>
                  {field}: {message}
                </li>
              ))}
            </ul>
          </div>
        ))}
      {problem && (
        <div role="alert" className="gdata__problem">
          <p>{problem.message}</p>
          {problem.fields && (
            <ul>
              {Object.entries(problem.fields).map(([field, message]) => (
                <li key={field}>
                  {field}: {message}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      {retry && <Button onClick={retry}>ลองใหม่</Button>}
      {switchTo && (
        <ConfirmDialog title="มีค่าที่ยังไม่บันทึก" confirmLabel="ทิ้งที่แก้แล้วไปต่อ" cancelLabel="ยกเลิก" onCancel={() => setSwitchTo(undefined)} onConfirm={() => void open(switchTo)}>
          ชุด {selected?.name} มีค่าที่แก้ไว้แต่ยังไม่ได้บันทึก ถ้าไปชุด {switchTo} ค่าที่แก้จะหายไป
        </ConfirmDialog>
      )}
      {compact && moreTools}
      {status && <p role="status">{status}</p>}
      {busy && <p aria-live="polite">กำลังทำงาน…</p>}
      {selected && (
        <section aria-label={`แก้ ${selected.name}`} className="gdata__editor">
          <h3>
            {selected.name} <small>({selected.file}, แก้ล่าสุด {when(selected.updatedAt)})</small>
          </h3>
          {tableSet ? (
            <>
              <div role="tablist" className="gdata__actions">
                {(['table', 'json'] as const).map((t) => (
                  <button key={t} type="button" role="tab" aria-selected={tab === t} onClick={() => setTab(t)}>
                    {t === 'table' ? 'ตาราง' : 'ขั้นสูง (JSON)'}
                  </button>
                ))}
              </div>
              {tab === 'json' ? (
                jsonBox
              ) : formRows ? (
                <GameDataTable
                  name={selected.name}
                  set={tableSet}
                  rows={formRows}
                  problems={{ ...clientProblems, ...problem?.fields }}
                  serverFields={problem?.fields}
                  connection={{ apiBaseUrl, token }}
                  onChange={(rows) => setText(pretty(rows))}
                  saveButton={saveButton}
                />
              ) : (
                <p>JSON ดิบอ่านเป็นรายการ record ไม่ได้ แก้ JSON ให้ถูกก่อนจึงจะใช้ตารางได้</p>
              )}
            </>
          ) : isVoice || isMemory ? (
            <>
              {voice ? (
                <VoiceForm value={voice} problems={problem?.fields ?? {}} onChange={(v) => setText(pretty(v))} />
              ) : memory ? (
                <PlayerMemoryForm value={memory} problems={problem?.fields ?? {}} onChange={(v) => setText(pretty(v))} />
              ) : (
                <p>JSON ดิบอ่านเป็นชุด {selected?.name} ไม่ได้ แก้ JSON ให้ถูกก่อนจึงจะใช้แบบฟอร์มได้</p>
              )}
              <details>
                <summary>แก้เป็น JSON ดิบ</summary>
                {jsonBox}
              </details>
            </>
          ) : (
            jsonBox
          )}
          {!saveInTable && <div className="gdata__actions">{saveButton}</div>}
        </section>
      )}
      {incoming && (
        <section aria-label={`นำเข้า ${incoming.set.name} จากไฟล์`} className="gdata__editor gdata__audit">
          <h3>
            นำเข้า {incoming.set.name} จาก {incoming.set.file}: {incoming.changes.length} แถวที่เปลี่ยน
          </h3>
          <p>ยืนยันแล้วค่าใน DB จะเป็นตามไฟล์ (มี backup + ประวัติ และกด undo ย้อนได้)</p>
          <Changes changes={incoming.changes} />
          <div className="gdata__actions">
            <button type="button" disabled={busy || incoming.changes.length === 0} onClick={confirmImport}>
              ยืนยันนำเข้า
            </button>
            <button type="button" disabled={busy} onClick={() => setIncoming(undefined)}>
              ยกเลิก
            </button>
          </div>
        </section>
      )}
      {!compact && moreTools}
    </div>
  );
}
