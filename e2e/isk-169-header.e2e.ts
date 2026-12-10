import { expect, test } from '@playwright/test';
import { E2E_CREATE_CODE } from '../playwright.config.ts';

// ISK-169_C7_header_leave_journey: create a game -> the header shows the creator's name + avatar button -> menu -> ออกจากเกม -> home join form, no avatar button.
test('ISK-169_C7_header_leave_journey', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'สร้างเกม', exact: true }).click();
  await page.getByLabel('Create code').fill(E2E_CREATE_CODE);
  await page.getByLabel('ชื่อเกม').fill('e2e game');
  await page.getByLabel('ชื่อผู้เล่นของคุณ').fill('e2e-player');
  await page.getByLabel('PIN ของคุณ').fill('1234');
  await page.getByRole('button', { name: 'สร้างเกมและรับโค้ด' }).click();
  await expect(page.getByRole('region', { name: 'ห้องรอ' })).toBeVisible({ timeout: 15_000 });

  const me = page.getByRole('banner').getByRole('button', { name: 'e2e-player' });
  await expect(me).toBeVisible();
  await expect(page.getByText('เข้าเกมแล้ว')).toHaveCount(0);
  await me.click();
  await page.getByRole('menuitem', { name: 'ออกจากเกม' }).click();

  await expect(page.getByLabel('โค้ดเกม')).toBeVisible();
  await expect(page.getByRole('banner').getByRole('button', { name: 'e2e-player' })).toHaveCount(0);
});
