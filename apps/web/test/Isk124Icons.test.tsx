// ISK-124: the picture of a status / skill / item next to its name in Play, the GM console and character creation.
import { GmConsoleResponse, type CharacterView, type InventoryEntry, type LootOption, type LootView, type StatusView } from '@isekai/protocol';
import { CONTRACT_FIXTURES } from '@isekai/protocol/contract';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CharacterScreen } from '../src/CharacterScreen.tsx';
import { GmConsole } from '../src/GmConsole.tsx';
import { LootStep } from '../src/LootStep.tsx';
import { Entry, SelfStatus } from '../src/play/SelfColumn.tsx';
import { GameIcon } from '../src/ui/GameIcon.tsx';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const ID = 'c'.repeat(64);
const FEAR: StatusView = { label: 'หวาดกลัว', kind: 'debuff', description: 'ใจสั่น ทำอะไรก็พลาดง่ายขึ้น', icon: { kind: 'builtin', name: 'fx-fear' } };
const BLESS: StatusView = { label: 'พรอันศักดิ์สิทธิ์', kind: 'buff', description: 'โชคเข้าข้าง', icon: { kind: 'upload', id: ID } };
const base = CONTRACT_FIXTURES.CharacterResponse[0]!.character as CharacterView;
const withStatuses = (statuses: StatusView[]): CharacterView => ({ ...base, statuses, editable: true });
const chipList = () => screen.getByRole('list', { name: 'สถานะ' });

const option = (id: string, kind: 'skill' | 'item', name: string, icon: LootOption['icon']): LootOption => ({
  id, kind, name, description: `${name} คำอธิบาย`, rank: 'B', triggerType: 'Active', dailyLimit: 3, verbTags: [], targetTags: [], effects: [], icon,
});
const HEAL = { kind: 'builtin', name: 'fx-heal' } as const;
const lootView = (patch: Partial<LootView>): LootView => ({ offer: null, chosen: null, rerollsUsed: 0, rerollLimit: null, canReroll: true, needsNewChoice: false, ...patch });

/** GET answers by the end of the path; the rest is a 404 (the looks options are not needed here). */
function stubApi(routes: Record<string, unknown>) {
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const key = `${init?.method ?? 'GET'} ${String(input).replace(/^https?:\/\/[^/]+/, '')}`;
    return key in routes ? Response.json(routes[key]) : Response.json({ code: 'not_found', message: 'x' }, { status: 404 });
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

async function reviewCard(character: CharacterView, loot: LootView) {
  stubApi({ 'GET /api/game/character': { character }, 'GET /api/game/character/loot': { loot } });
  render(<CharacterScreen apiBaseUrl="" token="t" onSessionLost={() => {}} />);
  fireEvent.click(await screen.findByRole('button', { name: /ของติดตัว/ }));
  await screen.findByRole('list', { name: 'ของติดตัวที่เลือก' });
  fireEvent.click(screen.getByRole('button', { name: 'ถัดไป: ตรวจทาน' }));
  return screen.findByRole('region', { name: 'ตัวละครของคุณ' });
}

describe('ISK-124', () => {
  it('ISK-124_C1_status_chips', async () => {
    const view = render(<SelfStatus character={withStatuses([FEAR, BLESS])} secret="x" drowsy={false} />);
    const chips = within(chipList()).getAllByRole('listitem');
    expect(chips).toHaveLength(2);
    expect(within(chips[0]!).getByRole('img', { name: 'หวาดกลัว' })).toBeTruthy();
    expect(within(chips[0]!).getByText('หวาดกลัว')).toBeTruthy();
    const second = within(chips[1]!).getByRole('img', { name: 'พรอันศักดิ์สิทธิ์' });
    expect(second.getAttribute('src')).toBe(`/api/images/${ID}`);
    expect(chips[0]!.className).not.toBe(chips[1]!.className);
    expect(chips[0]!.className).toContain('debuff');
    expect(chips[1]!.className).toContain('buff');
    view.rerender(<SelfStatus character={withStatuses([])} secret="x" drowsy={false} />);
    expect(screen.queryByRole('list', { name: 'สถานะ' })).toBeNull();
    cleanup();

    const card = await reviewCard(withStatuses([FEAR, BLESS]), lootView({ chosen: { strength: { label: 'ก', description: 'ก' }, weakness: { label: 'ข', description: 'ข' }, skill: option('s1', 'skill', 'อ่านสีหน้า', HEAL), item: option('i1', 'item', 'สมุดจด', HEAL) } }));
    const list = within(within(card).getByRole('list', { name: 'สถานะ' }));
    for (const s of [FEAR, BLESS]) {
      expect(list.getByRole('img', { name: s.label })).toBeTruthy();
      expect(list.getByText(s.label)).toBeTruthy();
    }
  });

  it('ISK-124_C2_description_no_number', () => {
    render(<SelfStatus character={withStatuses([{ ...FEAR, description: 'ใจสั่น ทอยแย่ลงหน่อย' }, BLESS])} secret="x" drowsy={false} />);
    expect(screen.queryByText('ใจสั่น ทอยแย่ลงหน่อย')).toBeNull();
    fireEvent.focus(within(chipList()).getByRole('button', { name: /หวาดกลัว/ }));
    expect(screen.getByText('ใจสั่น ทอยแย่ลงหน่อย')).toBeTruthy();
    expect(document.body.textContent).not.toContain('-3');
    fireEvent.blur(within(chipList()).getByRole('button', { name: /หวาดกลัว/ }));
    fireEvent.click(within(chipList()).getByRole('button', { name: /หวาดกลัว/ }));
    expect(screen.getByText('ใจสั่น ทอยแย่ลงหน่อย')).toBeTruthy();
  });

  it('ISK-124_C3_skill_icon', async () => {
    const entry: InventoryEntry = { id: 's1', name: 'อ่านสีหน้า', rank: 'B', alignment: null, category: 'x', triggerType: 'Active', dailyLimit: 3, usesLeftToday: 2, description: 'd', icon: HEAL };
    const onUse = vi.fn();
    render(
      <ul>
        <Entry entry={entry} onUse={onUse} />
      </ul>,
    );
    expect(screen.getByRole('img', { name: 'อ่านสีหน้า' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /ใช้/ }));
    expect(onUse).toHaveBeenCalledWith('อ่านสีหน้า');
    cleanup();

    const card = await reviewCard(withStatuses([]), lootView({ chosen: { strength: { label: 'ก', description: 'ก' }, weakness: { label: 'ข', description: 'ข' }, skill: option('s1', 'skill', 'อ่านสีหน้า', HEAL), item: option('i1', 'item', 'สมุดจด', HEAL) } }));
    expect(within(card).getByRole('img', { name: 'อ่านสีหน้า' })).toBeTruthy();
    expect(within(card).getByRole('img', { name: 'สมุดจด' })).toBeTruthy();
  });

  it('ISK-124_C4_gm_and_loot', async () => {
    const view = GmConsoleResponse.parse(CONTRACT_FIXTURES.GmConsoleResponse[0]);
    stubApi({ 'GET /api/game/gm/console': view, 'GET /api/game/gm/log': CONTRACT_FIXTURES.GmLogResponse[0] });
    render(<GmConsole apiBaseUrl="http://api" token="tok" refreshKey="1" />);
    const people = within(await screen.findByRole('region', { name: 'ตัวละครทั้งหมด' }));
    expect(people.getByRole('img', { name: 'หวาดกลัว' })).toBeTruthy();
    expect(people.getByText(/หวาดกลัว \(Venom of Despair\) d20 -3 อีก 2 เทิร์น/)).toBeTruthy();
    const npcs = within(screen.getByRole('region', { name: 'NPC และค่าความสัมพันธ์' }));
    expect(npcs.getByRole('img', { name: 'มึนงง' })).toBeTruthy();
    expect(npcs.getByText(/มึนงง \(Mist of Confusion\) d20 -2 อีก 1 เทิร์น/)).toBeTruthy();
    cleanup();

    const offer = { strength: { label: 'ก', description: 'ก' }, weakness: { label: 'ข', description: 'ข' }, skills: [option('s1', 'skill', 'อ่านสีหน้า', HEAL), option('s2', 'skill', 'สายตาเหยี่ยว', { kind: 'upload', id: ID })], items: [option('i1', 'item', 'เสื้อหนัง', HEAL)] };
    const fetchMock = stubApi({ 'GET /api/game/character/loot': { loot: lootView({ offer }) }, 'POST /api/game/character/loot/choose': { loot: lootView({}) } });
    render(<LootStep apiBaseUrl="" token="t" onSessionLost={() => {}} />);
    for (const name of ['อ่านสีหน้า', 'สายตาเหยี่ยว', 'เสื้อหนัง']) {
      const label = (await screen.findByRole('radio', { name: new RegExp(name) })).closest('label')!;
      // beside its name, so the picture itself is decoration here
      expect(label.querySelector('.game-icon')).toBeTruthy();
    }
    fireEvent.click(screen.getByRole('radio', { name: /สายตาเหยี่ยว/ }));
    fireEvent.click(screen.getByRole('radio', { name: /เสื้อหนัง/ }));
    fireEvent.click(screen.getByRole('button', { name: /ยืนยัน|เลือก/ }));
    await waitFor(() => expect(fetchMock.mock.calls.some(([, i]) => i?.method === 'POST')).toBe(true));
    const post = fetchMock.mock.calls.find(([, i]) => i?.method === 'POST')!;
    expect(JSON.parse(String(post[1]?.body))).toEqual({ skillIds: ['s2'], itemIds: ['i1'] });
  });

  it('ISK-124_C5_img_error_fallback', () => {
    render(<SelfStatus character={withStatuses([BLESS])} secret="x" drowsy={false} />);
    const chip = within(chipList()).getAllByRole('listitem')[0]!;
    fireEvent.error(within(chip).getByRole('img', { name: 'พรอันศักดิ์สิทธิ์' }));
    const shown = within(chip).getByRole('img', { name: 'พรอันศักดิ์สิทธิ์' });
    expect(shown.tagName).not.toBe('IMG');
    expect(within(chip).getByText('พรอันศักดิ์สิทธิ์')).toBeTruthy();
    cleanup();
    const ref = render(<GameIcon icon={{ kind: 'builtin', name: 'fx-debuff' }} label="r" />);
    const debuffMask = ref.container.querySelector('.game-icon')!.innerHTML;
    cleanup();
    render(<SelfStatus character={withStatuses([{ ...BLESS, kind: 'debuff', label: 'ถูกสาป' }])} secret="x" drowsy={false} />);
    fireEvent.error(screen.getByRole('img', { name: 'ถูกสาป' }));
    expect(screen.getByRole('img', { name: 'ถูกสาป' }).innerHTML).toBe(debuffMask);
    expect(within(chipList()).getByText('ถูกสาป')).toBeTruthy();
  });
});
