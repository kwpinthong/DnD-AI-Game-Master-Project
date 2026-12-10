import { expect, test, type Page } from '@playwright/test';
import { enterAs, intoRoom, mapOf, startGame, startGameOnTheMap, submitAction, until, type MapJson, type Seat } from './support.ts';

const openMap = async (page: Page) => {
  await page.getByRole('button', { name: 'แผนที่' }).first().click();
  const map = page.getByRole('dialog', { name: 'แผนที่' });
  await expect(map).toBeVisible();
  return map;
};

/** A place you can walk to from where you are now: faint, with a "go" travel. */
const nextStop = (v: MapJson) => v.places.find((p) => p.tier === 'faint' && p.travel?.action === 'go' && p.name)!;

async function travelThroughMap(a: Seat, b: Seat, page: Page, map: ReturnType<Page['getByRole']>, name: string, toId: string) {
  await map.getByRole('button', { name, exact: true }).click();
  await page.getByRole('dialog', { name, exact: true }).getByRole('button', { name: 'เดินทาง' }).click();
  // the rest of the table acts; the mover's own trip is their action (a rejected second action is fine)
  await submitAction(b);
  await submitAction(a).catch(() => {});
  const after = await until(() => mapOf(a), (v) => v.you?.placeId === toId);
  expect(after.you?.placeId).toBe(toId);
}

test('ISK159_C6_mobile_journey', async ({ browser }) => {
  test.setTimeout(120_000);
  const { a, b } = await startGameOnTheMap(false);
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true });
  const page = await enterAs(context, a);
  await intoRoom(page);
  const start = await mapOf(a);
  const stop = nextStop(start);

  // ISK-178: the map's door is in the ☰ menu
  const openMap = async () => {
    await page.getByRole('button', { name: 'เมนู', exact: true }).click();
    await page.getByRole('dialog', { name: 'เมนู', exact: true }).getByRole('button', { name: 'แผนที่' }).click();
  };
  await openMap();
  const map = page.getByRole('dialog', { name: 'แผนที่' });
  await expect(map.locator(`.citymap__pin--you[data-pin="${start.you!.placeId}"]`)).toBeAttached();
  await map.getByRole('button', { name: stop.name!, exact: true }).click();
  const sheet = page.getByRole('dialog', { name: stop.name!, exact: true });
  await expect(sheet.getByRole('button', { name: 'เดินทาง' })).toBeVisible();
  await sheet.getByRole('button', { name: 'เดินทาง' }).click();
  await submitAction(b);
  await submitAction(a).catch(() => {});
  await until(() => mapOf(a), (v) => v.you?.placeId === stop.id);

  await openMap();
  const after = page.getByRole('dialog', { name: 'แผนที่' });
  await expect(after.locator(`.citymap__pin--you[data-pin="${stop.id}"]`)).toBeAttached({ timeout: 15_000 });
  await after.getByRole('button', { name: stop.name!, exact: true }).click();
  await expect(page.getByRole('dialog', { name: stop.name!, exact: true }).getByRole('img')).toBeVisible();
  await context.close();
});

const tiers = (map: ReturnType<Page['getByRole']>) => async () => ({
  clear: await map.locator('.citymap__pin--clear').count(),
  faint: await map.locator('.citymap__pin--faint').count(),
  fog: await map.locator('.citymap__pin--fog').count(),
});

test('ISK159_C4_gm_journey', async ({ browser }) => {
  test.setTimeout(120_000);
  const { gm, b } = await startGame(true);
  const view = { width: 1366, height: 800 };
  const gmPage = await enterAs(await browser.newContext({ viewport: view }), gm!);
  await intoRoom(gmPage);
  await gmPage.getByRole('tab', { name: 'แผนที่' }).click();
  const gmMap = gmPage.getByRole('region', { name: 'แผนที่' });
  const real = await mapOf(gm!); // the GM's own answer: every place, everybody where they really are
  expect(real.people.length).toBe(2);
  // every pin is clear (a place with no pin on the picture, like the rift, is in the list only)
  expect(real.places.every((p) => p.tier === 'clear')).toBe(true);
  await expect(gmMap.locator('.citymap__pin--clear').first()).toBeVisible();
  await expect(gmMap.locator('.citymap__pin--faint, .citymap__pin--fog')).toHaveCount(0);
  for (const person of real.people.filter((p) => p.placeId !== 'astral-rift')) {
    await expect(gmMap.locator(`[data-pin="${person.placeId}"]`).getByRole('img', { name: person.name! })).toBeVisible();
  }

  // 'ดูแบบผู้เล่น' B = what B sees on B's own page
  await gmMap.getByLabel('ดูแบบผู้เล่น').selectOption({ label: 'ดาริน' });
  await expect(gmMap.locator('.gm-map__as')).toContainText('ดาริน');
  const bPage = await enterAs(await browser.newContext({ viewport: view }), b);
  await intoRoom(bPage);
  await bPage.getByRole('button', { name: 'แผนที่' }).first().click();
  const bMap = bPage.getByRole('dialog', { name: 'แผนที่' });
  await expect(bMap.locator('.citymap__pin--fog').first()).toBeAttached();
  const mine = await tiers(bMap)();
  await expect.poll(tiers(gmMap)).toEqual(mine);
});

test('ISK159_C3_player_journey', async ({ browser }) => {
  test.setTimeout(120_000);
  const { a, b } = await startGameOnTheMap(false);
  const context = await browser.newContext({ viewport: { width: 1366, height: 800 } });
  const page = await enterAs(context, a);
  await intoRoom(page);
  const start = await mapOf(a);
  const spawn = start.places.find((p) => p.id === start.you!.placeId)!;
  const stop = nextStop(start);

  const map = await openMap(page);
  await expect(map.getByRole('button', { name: spawn.name!, exact: true })).toBeVisible();
  await expect(map.locator('[data-pin]:not(:has(button))').first()).toBeAttached(); // fog: a pin with nothing in it
  await travelThroughMap(a, b, page, map, stop.name!, stop.id);

  // the move closed the map; opened again it shows the new place as clear: its card has the picture (a faint one has none)
  const reopened = await openMap(page);
  await reopened.getByRole('button', { name: stop.name!, exact: true }).click();
  await expect(page.getByRole('dialog', { name: stop.name!, exact: true }).getByRole('img')).toBeVisible({ timeout: 15_000 });

  await page.reload();
  await intoRoom(page);
  const again = await openMap(page);
  await again.getByRole('button', { name: stop.name!, exact: true }).click();
  await expect(page.getByRole('dialog', { name: stop.name!, exact: true }).getByRole('img')).toBeVisible();
  await context.close();
});
