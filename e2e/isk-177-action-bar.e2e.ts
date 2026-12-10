import { expect, test } from '@playwright/test';
import { enterAs, intoRoom, startGame } from './support.ts';

// ISK-177_C8: a real game of two at 1366: A picks a kind from [ประเภท], types on, sends; B sees 1/2; A edits and sends again; B still sees 1/2.
test('ISK-177_C8_send_edit_resend', async ({ browser }) => {
  test.setTimeout(120_000);
  const { a, b } = await startGame(false);
  const view = { width: 1366, height: 900 };
  const pageA = await enterAs(await browser.newContext({ viewport: view }), a);
  const pageB = await enterAs(await browser.newContext({ viewport: view }), b);
  await intoRoom(pageA);
  await intoRoom(pageB);

  const form = pageA.getByRole('form', { name: 'ส่ง action' });
  await form.getByRole('button', { name: 'ประเภท' }).click();
  await pageA.getByRole('menuitem', { name: 'สังเกต' }).click();
  const box = form.getByRole('textbox', { name: 'พิมพ์สิ่งที่จะทำ' });
  await box.pressSequentially(' รอบตัวมีอะไรแปลก');
  await expect(box).toHaveValue('สังเกต รอบตัวมีอะไรแปลก');
  await form.getByRole('button', { name: 'ส่ง action' }).click();

  await expect(form.getByText('ส่งแล้ว (เปิดเผย): สังเกต รอบตัวมีอะไรแปลก')).toBeVisible({ timeout: 15_000 });
  await expect(pageB.getByText('ส่งแล้ว 1/2').first()).toBeVisible({ timeout: 15_000 });

  await form.getByRole('button', { name: 'แก้ไข' }).click();
  await expect(box).toHaveValue('สังเกต รอบตัวมีอะไรแปลก');
  await box.fill('สังเกต ประตูหลังร้าน');
  await form.getByRole('button', { name: 'ส่งแทนของเดิม' }).click();

  await expect(form.getByText('ส่งแล้ว (เปิดเผย): สังเกต ประตูหลังร้าน')).toBeVisible({ timeout: 15_000 });
  await expect(pageB.getByText('ส่งแล้ว 1/2').first()).toBeVisible();
});
