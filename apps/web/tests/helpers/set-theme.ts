import { expect, type Page } from '@playwright/test';

export async function setTheme(page: Page, theme: 'light' | 'dark') {
  const toggle = page.getByRole('button', { name: 'Тёмная тема' });
  const pressed = theme === 'dark' ? 'true' : 'false';
  await expect(toggle).toHaveAttribute('aria-pressed', /true|false/);
  if (await toggle.getAttribute('aria-pressed') !== pressed) await toggle.click();
  await expect(toggle).toHaveAttribute('aria-pressed', pressed);
}
