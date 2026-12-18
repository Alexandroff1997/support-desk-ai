import AxeBuilder from '@axe-core/playwright';
import { test } from './fixtures';
import { expect, type Page } from '@playwright/test';

const email = 'customer1@example.test';
const password = 'SupportDeskDemo123!';

async function openHelp(page: Page) {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/login');
  await page.getByLabel('Электронная почта').fill(email);
  await page.getByLabel('Пароль').fill(password);
  await page.getByRole('button', { name: 'Войти' }).click();
  await expect(page).toHaveURL(/\/help$/);
  await expect(page.getByRole('heading', { name: /Чем помочь, Клиент/ })).toBeVisible();
}

test('mobile help searches the real FAQ, returns focus from profile and stays accessible in both themes', async ({ page }) => {
  await openHelp(page);
  await expect(page.getByRole('link', { name: 'Все заявки' })).toHaveAttribute('href', '/tickets');
  await expect(page.getByRole('link', { name: 'Написать в поддержку' })).toHaveAttribute('href', '/tickets/new');

  const search = page.getByRole('searchbox', { name: 'Поиск по вопросам' });
  await page.keyboard.press('/');
  await expect(search).toBeFocused();
  await search.fill('гарантия');
  await expect(page.getByText('Что нужно для гарантии?')).toBeVisible();
  await expect(page.getByText('Сколько занимает доставка?')).toHaveCount(0);
  await search.press('Enter');
  await expect(page.getByText('Что нужно для гарантии?')).toBeFocused();
  await expect(page.getByText(/номер заказа и описание неисправности/)).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);

  const profileTrigger = page.getByRole('button', { name: 'Профиль и настройки' });
  await profileTrigger.focus();
  await page.keyboard.press('Enter');
  const profile = page.getByRole('dialog', { name: 'Профиль и настройки' });
  await expect(profile).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(profile).toBeHidden();
  await expect(profileTrigger).toBeFocused();

  const themeToggle = page.getByRole('button', { name: 'Тёмная тема' });
  await themeToggle.click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  let results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(results.violations).toEqual([]);
  await themeToggle.click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(results.violations).toEqual([]);
});
