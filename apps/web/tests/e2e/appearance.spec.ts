import { expect } from '@playwright/test';
import { test } from './fixtures';

const ticketId = '33333333-3333-4333-8333-333333333333';

async function openAppearance(page: import('@playwright/test').Page) {
  const trigger = page.getByRole('button', { name: /(Настройки|Профиль и настройки)$/ });
  await trigger.click();
  return page.getByRole('dialog').getByRole('button', { name: 'Снег', exact: true });
}

test('snow stays enabled across navigation, leaves the app usable and switches off from another control', async ({ page }, testInfo) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('/login');
  let snow = await openAppearance(page);
  const layer = page.locator('.snow-layer');
  await expect(snow).toHaveAttribute('aria-pressed', 'false');
  await expect(layer).toBeHidden();
  await snow.focus();
  await page.keyboard.press('Enter');
  await expect(layer).toBeVisible();
  await expect(layer).toHaveCSS('pointer-events', 'none');
  await expect(layer).toHaveAttribute('aria-hidden', 'true');
  await snow.click();
  await expect(layer).toBeHidden();
  await page.keyboard.press('Escape');

  await page.getByLabel('Электронная почта').fill('agent1@example.test');
  await page.getByLabel('Пароль').fill('SupportDeskDemo123!');
  await page.getByRole('button', { name: 'Войти' }).click();
  await expect(page).toHaveURL(/\/desk$/);
  snow = await openAppearance(page);
  await expect(snow).toHaveAttribute('aria-pressed', 'false');
  await snow.click();
  await expect(snow).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('Escape');
  await page.getByRole('link', { name: 'Назначенные мне', exact: true }).click();
  const ticket = page.getByRole('table', { name: 'Заявки' }).getByRole('link', { name: 'Где мой заказ?' });
  await expect(ticket).toHaveCSS('text-decoration-line', 'none');
  await ticket.click();
  await expect(page).toHaveURL(`/tickets/${ticketId}`);
  snow = await openAppearance(page);
  await expect(snow).toHaveAttribute('aria-pressed', 'true');
  await expect(layer).toBeVisible();
  await page.keyboard.press('Escape');
  await page.screenshot({ path: testInfo.outputPath('snow-desktop-light.png') });

  await page.setViewportSize({ width: 320, height: 720 });
  snow = await openAppearance(page);
  await expect(snow).toBeInViewport({ ratio: 1 });
  await page.keyboard.press('Escape');
  const theme = page.getByRole('button', { name: 'Тёмная тема' }).first();
  await theme.click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  snow = await openAppearance(page);
  await expect(snow).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('Escape');
  const message = page.getByRole('textbox', { name: 'Сообщение' });
  await message.fill('Сообщение под снегом');
  await page.getByRole('button', { name: 'Отправить сообщение' }).click();
  await expect(page.getByRole('article').last()).toContainText('Сообщение под снегом');
  await expect(message).toHaveValue('');
  await expect(message).toHaveCSS('font-size', '16px');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await page.screenshot({ path: testInfo.outputPath('snow-mobile-dark.png') });

  snow = await openAppearance(page);
  const menuSnow = snow;
  await expect(menuSnow).toHaveAttribute('aria-pressed', 'true');
  await menuSnow.click();
  await expect(layer).toBeHidden();
  await expect(snow).toHaveAttribute('aria-pressed', 'false');
  await page.keyboard.press('Escape');
  expect(errors).toEqual([]);
});

test('reduced motion keeps the snow static across the viewport', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: 'dark' });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/login');
  const snow = await openAppearance(page);
  await snow.click();
  const layer = page.locator('.snow-layer');
  await expect(layer).toBeVisible();
  await expect(layer).toHaveCSS('position', 'fixed');
  await expect(layer).toHaveCSS('color', 'rgba(240, 232, 255, 0.8)');
  await expect(layer.locator('.snowflake').first()).toHaveCSS('animation-name', 'none');
  expect(await layer.boundingBox()).toEqual({ x: 0, y: 0, width: 390, height: 844 });
  await page.getByRole('button', { name: 'Снег', exact: true }).click();
  await expect(layer).toBeHidden();
});
