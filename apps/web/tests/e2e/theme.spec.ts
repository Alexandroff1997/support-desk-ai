import { expect, test, type Locator } from '@playwright/test';

function luminance(rgb: string) {
  const channels = rgb.match(/[\d.]+/g)?.map(Number) ?? [];
  if (channels.length !== 3) throw new Error(`Expected an opaque RGB color, got ${rgb}`);

  const [red, green, blue] = channels.map((channel) => {
    const value = channel / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

function contrast(first: string, second: string) {
  const a = luminance(first);
  const b = luminance(second);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

function getColors(locator: Locator) {
  return locator.evaluate((element) => {
    const { color, backgroundColor, borderColor, outlineColor } = getComputedStyle(element);
    return { color, backgroundColor, borderColor, outlineColor };
  });
}

test('the server validates the theme and renders the persisted selection on every page', async ({ page, context, baseURL }) => {
  if (!baseURL) throw new Error('Playwright baseURL is required');
  const hydrationErrors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error' && /hydration|server rendered/i.test(message.text())) {
      hydrationErrors.push(message.text());
    }
  });
  await context.addCookies([{ name: 'theme', value: 'invalid', url: baseURL }]);
  const fallback = await page.request.get('/');
  expect((await fallback.text()).match(/<html[^>]*>/)?.[0]).toContain('data-theme="system"');

  await page.goto('/');
  await page.getByRole('combobox', { name: 'Тема' }).selectOption('dark');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  const response = await page.request.get('/demo/operator');
  expect((await response.text()).match(/<html[^>]*>/)?.[0]).toContain('data-theme="dark"');

  await page.reload();
  await expect(page.getByRole('combobox', { name: 'Тема' })).toHaveValue('dark');
  await page.goto('/missing');
  await expect(page.getByRole('combobox', { name: 'Тема' })).toHaveValue('dark');
  await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(16, 24, 32)');
  expect(hydrationErrors).toEqual([]);
});

test('system theme follows OS changes, while an explicit choice takes precedence', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('/');
  const theme = page.getByRole('combobox', { name: 'Тема' });
  await expect(theme).toHaveValue('system');
  await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(16, 24, 32)');
  await page.emulateMedia({ colorScheme: 'light' });
  await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(243, 246, 247)');

  await page.emulateMedia({ colorScheme: 'dark' });
  await theme.selectOption('light');
  await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(243, 246, 247)');
  await theme.selectOption('system');
  await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(16, 24, 32)');
  await page.reload();
  await expect(theme).toHaveValue('system');
  await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(16, 24, 32)');
});

for (const [theme, canvas, surface] of [
  ['light', 'rgb(243, 246, 247)', 'rgb(255, 255, 255)'],
  ['dark', 'rgb(16, 24, 32)', 'rgb(25, 37, 46)'],
]) {
  test(`${theme} controls, messages, focus, and errors have sufficient contrast`, async ({ page }) => {
    await page.goto('/');
    const picker = page.getByRole('combobox', { name: 'Тема' });
    await picker.selectOption(theme);
    await expect(page.locator('body')).toHaveCSS('background-color', canvas);
    await expect(picker).toHaveCSS('background-color', surface);
    const control = await getColors(picker);
    expect(contrast(control.color, surface)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(control.borderColor, surface)).toBeGreaterThanOrEqual(3);

    for (const message of await page.getByRole('list', { name: 'История сообщений' }).locator('article > p').all()) {
      const colors = await getColors(message);
      expect(contrast(colors.color, colors.backgroundColor)).toBeGreaterThanOrEqual(4.5);
    }

    const details = page.getByRole('button', { name: 'Детали заявки' });
    await page.keyboard.press('Tab');
    await details.focus();
    await expect(details).toHaveCSS('outline-width', '2px');
    expect(contrast((await getColors(details)).outlineColor, surface)).toBeGreaterThanOrEqual(3);

    await details.click();
    const close = page.getByRole('dialog').getByRole('button', { name: 'Закрыть' });
    await close.hover();
    const hovered = await getColors(close);
    expect(contrast(hovered.color, hovered.backgroundColor)).toBeGreaterThanOrEqual(4.5);

    const error = await page.evaluate(() => {
      const probe = document.createElement('span');
      probe.style.color = 'var(--support-error)';
      document.body.append(probe);
      const { color } = getComputedStyle(probe);
      probe.remove();
      return color;
    });
    expect(contrast(error, canvas)).toBeGreaterThanOrEqual(4.5);
  });
}
