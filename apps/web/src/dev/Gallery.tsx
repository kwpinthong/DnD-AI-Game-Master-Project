import { BUILTIN_ICON_NAMES, type IconRef } from '@isekai/protocol';
import { CONTRACT, CONTRACT_SCREENS, type ScreenId } from '@isekai/protocol/contract';
import { useState } from 'react';
import { AppShell, Banner, Button, Divider, GameIcon, ICON_LABELS, IconPicker, PageLayout, Panel, type IconPickerProps, type ShellView } from '../ui/index.ts';
import { MOCK_TOKEN, mockBaseUrl, mockRoom } from '../mock/install.ts';
import type { MockOp } from '../mock/scenarios.ts';
import { SCENARIOS } from '../mock/scenarios.ts';
import { SCREEN_VIEWS } from './screens.tsx';
import './gallery.css';

/**
 * /dev/gallery (GEN-100, dev + VITE_MOCK=1 only): every screen of the GEN-099 contract × every mock scenario
 * that applies to it, each frame on its own mock server. `?screen=<id>&scenario=<id>` narrows it to one
 * screen / one frame (screenshot tests). Never in the production bundle (scripts/check-bundle.ts).
 */

export const GALLERY_PATH = '/dev/gallery';

const SIMULATE: { op: MockOp; label: string }[] = [
  { op: 'nextTurn', label: 'เปลี่ยนเทิร์น' },
  { op: 'othersSubmit', label: 'คนอื่นส่ง action' },
  { op: 'hit', label: 'โดนผลจากคนอื่น' },
  { op: 'drop', label: 'หลุดแล้วต่อใหม่' },
  { op: 'closeGame', label: 'ผู้ดูแลปิดเกม' },
];

/** The simulate buttons of one mock room. */
export function MockBar({ baseUrl }: { baseUrl: string }) {
  return (
    <div className="mock-bar" role="group" aria-label="จำลองเหตุการณ์">
      {SIMULATE.map((s) => (
        <button key={s.op} type="button" onClick={() => mockRoom(baseUrl).run(s.op)}>
          {s.label}
        </button>
      ))}
    </div>
  );
}

function contractLine(screen: ScreenId): string[] {
  return CONTRACT.filter((c) => (c.screens as readonly string[]).includes(screen)).map((c) => {
    const what = c.kind === 'http' ? `${c.method} ${c.path}` : `socket ${c.direction === 'client' ? 'ส่ง' : 'รับ'} ${c.type}`;
    return c.status === 'ready' ? what : `${what} (รอ ${c.owner})`;
  });
}

function Frame({ screen, scenarioId }: { screen: ScreenId; scenarioId: string }) {
  const view = SCREEN_VIEWS[screen];
  const scenario = SCENARIOS.find((s) => s.id === scenarioId)!;
  const baseUrl = mockBaseUrl(scenario.id, screen);
  return (
    <figure className="gallery-frame" aria-label={`${screen} · ${scenario.id}`}>
      <div className="gallery-frame__plate">
        <div className="gallery-frame__screen">{view.render?.({ baseUrl, token: MOCK_TOKEN, scenario: scenario.id })}</div>
      </div>
      <figcaption className="gallery-frame__caption">
        <span className="gallery-frame__title">{scenario.title}</span>
        <span className="gallery-frame__note">{scenario.note}</span>
        <a className="gallery-frame__open" href={`${GALLERY_PATH}?screen=${screen}&scenario=${scenario.id}`}>
          เปิดเดี่ยว
        </a>
      </figcaption>
      {view.socket && <MockBar baseUrl={baseUrl} />}
    </figure>
  );
}

const ICON_FALLBACK: IconRef = { kind: 'builtin', name: 'fx-debuff' };
const NOOP = () => {};

/** ISK-121: the 24 built-in icons at 16 and 24 px, and the IconPicker in every state. `?section=icons` shows only this. */
function IconsSection() {
  const base = mockBaseUrl('normal');
  const [value, setValue] = useState<IconRef | undefined>();
  const picker = (title: string, props: Partial<IconPickerProps>) => (
    <div className="gallery-icons__state">
      <h3>{title}</h3>
      <IconPicker apiBaseUrl={base} token={MOCK_TOKEN} value={undefined} onChange={NOOP} fallback={ICON_FALLBACK} {...props} />
    </div>
  );
  return (
    <section id="screen-icons" className="gallery-screen gallery-icons" aria-labelledby="title-icons">
      <h2 id="title-icons">ไอคอนสถานะและสกิล (ISK-121)</h2>
      <ul className="gallery-icons__sheet">
        {BUILTIN_ICON_NAMES.map((n) => (
          <li key={n}>
            <GameIcon icon={{ kind: 'builtin', name: n }} label={ICON_LABELS[n]} size={16} />
            <GameIcon icon={{ kind: 'builtin', name: n }} label={ICON_LABELS[n]} size={24} />
            <span>{ICON_LABELS[n]}</span>
            <code>{n}</code>
          </li>
        ))}
      </ul>
      <div className="gallery-icons__states">
        {picker('ว่าง (ใช้ไอคอนตามประเภท)', {})}
        {picker('เลือกแล้ว', { value: { kind: 'builtin', name: 'fx-poison' } })}
        {picker('ใช้งานได้จริง (เลือกแล้วค่าเปลี่ยน)', { value, onChange: setValue })}
        {picker('กำลังอัปโหลด', { demo: { busy: true } })}
        {picker('error', { demo: { error: 'รูปใหญ่เกิน 200 KB' } })}
      </div>
    </section>
  );
}

/** ISK-135: the shared kit pieces in every variant and state. `?section=ui-kit` shows only this. */
function UiKitSection() {
  const [view, setView] = useState<ShellView>('home');
  const variants = ['primary', 'secondary', 'danger', 'ornate'] as const;
  return (
    <section id="screen-ui-kit" className="gallery-screen gallery-kit" aria-labelledby="title-ui-kit">
      <h2 id="title-ui-kit">ชุดหน้าตา (ISK-135)</h2>
      <Banner>Banner เกมของฉัน</Banner>
      <Divider />
      <Panel title="Panel framed" variant="framed">
        <p>กรอบจาก kit-panel ใช้เป็นขอบของแผง</p>
      </Panel>
      <Divider />
      <div className="gallery-kit__buttons">
        {variants.map((v) => (
          <div key={v} className="gallery-kit__row">
            <Button variant={v}>{v}</Button>
            <Button variant={v} disabled>
              {v} disabled
            </Button>
            <Button variant={v} loading>
              {v}
            </Button>
          </div>
        ))}
      </div>
      <h3>AppShell 1366</h3>
      <div className="gallery-kit__shell gallery-kit__shell--wide">
        <AppShell view={view} onView={setView} compact={false} right={<Button variant="primary">สร้างเกมใหม่</Button>} />
      </div>
      <h3>PageLayout (ISK-170)</h3>
      <div className="gallery-kit__shell" data-sample="page-layout-aside">
        <PageLayout title="สร้างเกมใหม่" subtitle="เกมใช้เวลา 10 วัน" aside={<Panel title="สรุปเกม"><p>การ์ดข้าง 400px</p></Panel>}>
          <Panel title="ฟอร์ม"><p>เนื้อหาหลักกว้าง</p></Panel>
        </PageLayout>
      </div>
      <div className="gallery-kit__shell" data-sample="page-layout-single">
        <PageLayout title="เกมของฉัน" subtitle="ไม่มีการ์ดข้าง เต็มความกว้าง" actions={<Button variant="secondary">ตัวกรอง</Button>}>
          <Panel title="รายการ"><p>เนื้อหาเต็มความกว้าง</p></Panel>
        </PageLayout>
      </div>
      <div className="gallery-kit__shell" data-sample="page-layout-top">
        <PageLayout title="ตั้งค่าเกม" top={<p>ขั้น 1/3</p>} aside={<Panel title="คำแนะนำ"><p>การ์ดข้าง</p></Panel>}>
          <Panel title="ขั้นตอน"><p>เนื้อหาหลัก</p></Panel>
        </PageLayout>
      </div>
      <h3>AppShell 390</h3>
      <div className="gallery-kit__shell gallery-kit__shell--phone">
        <AppShell view={view} onView={setView} compact right={<Button variant="primary">สร้างเกมใหม่</Button>} />
      </div>
    </section>
  );
}

export function Gallery({ search }: { search: string }) {
  const params = new URLSearchParams(search);
  if (params.get('section') === 'ui-kit') {
    return (
      <div className="gallery gallery--single">
        <UiKitSection />
      </div>
    );
  }
  if (params.get('section') === 'icons') {
    return (
      <div className="gallery gallery--single">
        <IconsSection />
      </div>
    );
  }
  const onlyScreen = params.get('screen');
  const onlyScenario = params.get('scenario');
  const screens = CONTRACT_SCREENS.filter((s) => !onlyScreen || s.id === onlyScreen);
  const single = Boolean(onlyScreen && onlyScenario);

  // ISK-195: `bare=1` = only the page of that frame at the full viewport (no gallery head, caption, [เปิดเดี่ยว] or mock bar),
  // so a screenshot can be compared with a design board. The root is `data-design="screen"`.
  const bareScenario = SCENARIOS.find((sc) => sc.id === onlyScenario);
  if (params.get('bare') === '1' && onlyScreen && bareScenario && onlyScreen in SCREEN_VIEWS) {
    const screenId = onlyScreen as ScreenId;
    const view = SCREEN_VIEWS[screenId];
    return (
      <div className="gallery-bare" data-design="screen">
        {view.render?.({ baseUrl: mockBaseUrl(bareScenario.id, screenId), token: MOCK_TOKEN, scenario: bareScenario.id })}
      </div>
    );
  }

  return (
    <div className={single ? 'gallery gallery--single' : 'gallery'}>
      <header className="gallery__head">
        <h1>แกลเลอรีหน้าจอ</h1>
        <p>ทุกหน้าในสัญญา GEN-099 กับทุกสถานะที่ mock จำลองได้ ข้อมูลทั้งหมดมาจาก fixture ไม่ต่อ server</p>
        {(onlyScreen || onlyScenario) && <a href={GALLERY_PATH}>ดูทุกหน้า</a>}
      </header>
      {!onlyScreen && (
        <nav className="gallery__index" aria-label="หน้าในสัญญา">
          <ol>
            {CONTRACT_SCREENS.map((s) => (
              <li key={s.id} className={SCREEN_VIEWS[s.id].render ? undefined : 'gallery__index-missing'}>
                <a href={`#screen-${s.id}`}>{s.title}</a>
              </li>
            ))}
          </ol>
        </nav>
      )}
      <div className="gallery__screens">
        {screens.map((s) => {
          const view = SCREEN_VIEWS[s.id];
          const scenarios = SCENARIOS.filter((sc) => sc.screens.includes(s.id) && (!onlyScenario || sc.id === onlyScenario));
          return (
            <section key={s.id} id={`screen-${s.id}`} className="gallery-screen" data-screen={s.id} aria-labelledby={`title-${s.id}`}>
              <h2 id={`title-${s.id}`}>{s.title}</h2>
              {view.render ? (
                <p className="gallery-screen__page">
                  หน้า <code>{view.page}</code> {scenarios.length} สถานะ
                </p>
              ) : (
                <div className="gallery-screen__missing">
                  <p>ยังไม่มีหน้า ข้อมูลที่หน้านี้จะใช้:</p>
                  <ul>
                    {contractLine(s.id).map((line) => (
                      <li key={line}>
                        <code>{line}</code>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {view.render && (
                <div className="gallery-screen__frames">
                  {scenarios.map((sc) => (
                    <Frame key={sc.id} screen={s.id} scenarioId={sc.id} />
                  ))}
                </div>
              )}
            </section>
          );
        })}
        {!onlyScreen && !onlyScenario && <IconsSection />}
      </div>
    </div>
  );
}
