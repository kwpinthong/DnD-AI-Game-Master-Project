// ISK-191: the [สุ่มบุคลิก] button beside the personality field of the identity step (CharacterScreen, also LateJoinSetup).
import type { CharacterView, LootView } from "@isekai/protocol";
import { CONTRACT_FIXTURES } from "@isekai/protocol/contract";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CharacterScreen } from "../src/CharacterScreen.tsx";
import { LateJoinSetup } from "../src/LateJoinSetup.tsx";

type Handler = (
  url: string,
  init: RequestInit | undefined,
) => Response | Promise<Response>;
const noop = () => {};
const OPTIONS = CONTRACT_FIXTURES.PersonalityOptionsResponse[0]!;
const FIRST = "ใจเย็น กลัวความมืด อยากกลับบ้าน ชอบนับก้าว";
const LAST = "ขี้โมโห กลัวน้ำลึก อยากเป็นที่ยอมรับ ฮัมเพลงตอนกังวล";

function stubApi(routes: Record<string, Handler>) {
  const fetchMock = vi.fn(
    async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? "GET";
      const key = Object.keys(routes).find((k) => {
        const [m, p] = k.split(" ");
        return m === method && url.endsWith(p!);
      });
      if (!key) throw new Error(`unexpected request ${method} ${url}`);
      return routes[key]!(url, init);
    },
  );
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}
const callsTo = (
  fetchMock: ReturnType<typeof stubApi>,
  method: string,
  path: string,
) =>
  fetchMock.mock.calls.filter(
    ([input, init]) =>
      String(input).endsWith(path) && (init?.method ?? "GET") === method,
  );

const AVATAR_03 = {
  avatarId: "avatar-03",
  appearanceTraits: {
    hairColor: "black",
    hairStyle: "ponytail",
    eyes: "brown",
    build: "tall",
    outfit: "leather",
    feature: "scar",
  },
};
const saved = (personality: string): CharacterView => ({
  name: "ลิน",
  appearance: "ผมมัดหางสีดำ ดวงตาสีน้ำตาล รูปร่างผอมสูง สวมเกราะหนัง มีแผลเป็นที่แก้ม",
  personality,
  ...AVATAR_03,
  hp: { current: 100, max: 100 },
  stamina: { current: 30, max: 30 },
  coins: 0,
  socialTitle: "คนแปลกหน้า",
  conduct: "เป็นกลางสุดๆ",
  statuses: [],
  strength: null,
  weakness: null,
  editable: true,
});
const keptLoot = {
  offer: null,
  chosen: null,
  rerollsUsed: 0,
  rerollLimit: null,
  canReroll: true,
  needsNewChoice: false,
} as unknown as LootView;

const base = (more: Record<string, Handler> = {}) => ({
  "GET /api/game/character": () => Response.json({ character: null }),
  "GET /api/game/character/loot": () => Response.json({ loot: keptLoot }),
  "GET /api/appearance-options": () =>
    Response.json(CONTRACT_FIXTURES.AppearanceOptionsResponse[1]),
  "GET /api/personality-options": () => Response.json(OPTIONS),
  ...more,
});
const open = () =>
  render(<CharacterScreen apiBaseUrl="" token="tok" onSessionLost={noop} />);
const box = () => screen.getByLabelText("บุคลิก") as HTMLTextAreaElement;
const rollButton = () =>
  screen.getByRole("button", { name: "สุ่มบุคลิก" }) as HTMLButtonElement;
const typeInBox = (value: string) =>
  fireEvent.change(box(), { target: { value } });
const dialog = () =>
  screen.queryByRole("alertdialog", { name: "แทนบุคลิกที่พิมพ์ไว้?" });
const roll = async (random: number) => {
  vi.spyOn(Math, "random").mockReturnValue(random);
  await waitFor(() => expect(rollButton().disabled).toBe(false));
  fireEvent.click(rollButton());
};

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  sessionStorage.clear();
});

describe("ISK-191 random personality", () => {
  it("ISK-191_C1_empty_field_filled_at_once", async () => {
    stubApi(base());
    open();
    await screen.findByLabelText("ชื่อจริง");
    await roll(0);
    expect(box().value).toBe(FIRST);
    expect(dialog()).toBeNull();
  });

  it("ISK-191_C2_roll_again_replaces_own_roll_one_fetch", async () => {
    const fetchMock = stubApi(base());
    open();
    await screen.findByLabelText("ชื่อจริง");
    await roll(0);
    expect(box().value).toBe(FIRST);
    vi.spyOn(Math, "random").mockReturnValue(0.99);
    fireEvent.click(rollButton());
    expect(box().value).toBe(LAST);
    expect(dialog()).toBeNull();
    expect(callsTo(fetchMock, "GET", "/api/personality-options")).toHaveLength(
      1,
    );
  });

  it("ISK-191_C3_typed_text_asks_first_keep_or_replace_no_window_confirm", async () => {
    stubApi(base());
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
    open();
    await screen.findByLabelText("ชื่อจริง");
    typeInBox("ชอบแมว");
    await roll(0);
    expect(dialog()).not.toBeNull();
    fireEvent.click(
      within(dialog()!).getByRole("button", { name: "เก็บของเดิม" }),
    );
    expect(dialog()).toBeNull();
    expect(box().value).toBe("ชอบแมว");
    fireEvent.click(rollButton());
    fireEvent.click(within(dialog()!).getByRole("button", { name: "แทนเลย" }));
    expect(box().value).toBe(FIRST);
    expect(dialog()).toBeNull();
    expect(confirm).not.toHaveBeenCalled();
  });

  it("ISK-191_C4_edited_roll_counts_as_typed", async () => {
    stubApi(base());
    open();
    await screen.findByLabelText("ชื่อจริง");
    await roll(0);
    expect(box().value).toBe(FIRST);
    typeInBox(`${FIRST} และรักแมว`);
    vi.spyOn(Math, "random").mockReturnValue(0.99);
    fireEvent.click(rollButton());
    expect(dialog()).not.toBeNull();
    expect(box().value).toBe(`${FIRST} และรักแมว`);
    fireEvent.click(within(dialog()!).getByRole("button", { name: "แทนเลย" }));
    expect(box().value).toBe(LAST);
  });

  it.each([
    ["pending", () => new Promise<Response>(() => {}), "รอคลังบุคลิกโหลดก่อน"],
    [
      "500",
      () => Response.json({ code: "x", message: "x" }, { status: 500 }),
      "โหลดคลังบุคลิกไม่ได้",
    ],
  ])(
    "ISK-191_C5_library_%s_button_disabled_typing_and_save_work",
    async (_name, answer, reason) => {
      const fetchMock = stubApi(
        base({
          "GET /api/personality-options": answer,
          "POST /api/game/character": () =>
            Response.json({ character: saved("ใจเย็น") }),
        }),
      );
      open();
      await screen.findByLabelText("ชื่อจริง");
      const why = () =>
        document.getElementById(
          rollButton().getAttribute("aria-describedby") ?? "",
        )?.textContent;
      await waitFor(() => expect(why()).toBe(reason));
      expect(rollButton().disabled).toBe(true);
      fireEvent.change(screen.getByLabelText("ชื่อจริง"), {
        target: { value: "ลิน" },
      });
      typeInBox("ใจเย็น");
      expect(box().value).toBe("ใจเย็น");
      fireEvent.click(
        within(
          screen.getByRole("radiogroup", { name: "รูปตัวละคร" }),
        ).getAllByRole("radio")[2]!,
      );
      fireEvent.click(screen.getByRole("button", { name: "ถัดไป: ของติดตัว" }));
      await waitFor(() =>
        expect(callsTo(fetchMock, "POST", "/api/game/character")).toHaveLength(
          1,
        ),
      );
      expect(
        JSON.parse(
          String(
            callsTo(fetchMock, "POST", "/api/game/character")[0]![1]?.body,
          ),
        ).personality,
      ).toBe("ใจเย็น");
    },
  );

  it("ISK-191_C6_saved_character_roll_replace_save_puts_and_reloads_loot", async () => {
    const fetchMock = stubApi(
      base({
        "GET /api/game/character": () =>
          Response.json({ character: saved("เดิม") }),
        "PUT /api/game/character": (_u, init) =>
          Response.json({
            character: saved(JSON.parse(String(init?.body)).personality),
          }),
      }),
    );
    open();
    fireEvent.click(await screen.findByRole("button", { name: "ย้อนกลับ" }));
    await screen.findByLabelText("ชื่อจริง");
    await roll(0);
    fireEvent.click(within(dialog()!).getByRole("button", { name: "แทนเลย" }));
    expect(box().value).toBe(FIRST);
    // rolled but not saved: no PUT
    expect(callsTo(fetchMock, "PUT", "/api/game/character")).toHaveLength(0);
    const lootBefore = callsTo(
      fetchMock,
      "GET",
      "/api/game/character/loot",
    ).length;
    fireEvent.click(screen.getByRole("button", { name: "ถัดไป: ของติดตัว" }));
    await waitFor(() =>
      expect(callsTo(fetchMock, "PUT", "/api/game/character")).toHaveLength(1),
    );
    expect(
      JSON.parse(
        String(callsTo(fetchMock, "PUT", "/api/game/character")[0]![1]?.body),
      ).personality,
    ).toBe(FIRST);
    await waitFor(() =>
      expect(
        callsTo(fetchMock, "GET", "/api/game/character/loot"),
      ).toHaveLength(lootBefore + 1),
    );
  });

  it("ISK-191_C7_after_reload_saved_text_counts_as_typed", async () => {
    stubApi(
      base({
        "GET /api/game/character": () =>
          Response.json({ character: saved(FIRST) }),
      }),
    );
    open();
    fireEvent.click(await screen.findByRole("button", { name: "ย้อนกลับ" }));
    await screen.findByLabelText("ชื่อจริง");
    expect(box().value).toBe(FIRST);
    expect(dialog()).toBeNull();
    await roll(0.99);
    expect(dialog()).not.toBeNull();
  });

  it("ISK-191_C8_late_join_setup_has_the_button", async () => {
    stubApi({
      "GET /api/game/timeline": () =>
        Response.json({
          timeline: {
            view: "player",
            at: { day: 3, phase: "SOLARION" },
            ended: false,
            events: [],
          },
        }),
      ...base(),
    });
    render(
      <LateJoinSetup
        apiBaseUrl=""
        token="tok"
        onSessionLost={noop}
        onSpawned={noop}
      />,
    );
    await screen.findByLabelText("ชื่อจริง");
    await roll(0);
    expect(box().value).toBe(FIRST);
  });
});
