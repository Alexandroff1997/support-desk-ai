import { expect, test, type Locator, type Page } from '@playwright/test';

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

async function workspacePicker(page: Page) {
  await page.getByRole('button', { name: 'Настройки' }).click();
  return page.getByRole('combobox', { name: 'Тема' });
}

for (const theme of ['light', 'dark']) {
  test(`${theme} workspace palette and typography carry across pages`, async ({ page }, testInfo) => {
    await page.goto('/');
    await (await workspacePicker(page)).selectOption(theme);
    await page.keyboard.press('Escape');
    const workspace = page.locator('.ticket-workspace');
    const { backgroundColor, color } = await getColors(workspace);
    const fontFamily = await workspace.evaluate((element) => getComputedStyle(element).fontFamily);

    for (const [width, height] of [[390, 844], [1280, 900]]) {
      await page.setViewportSize({ width, height });
      for (const [path, heading, filename] of [
        ['/login', 'Вход', 'login'],
        ['/demo/customer', 'Мои заявки', 'customer-list'],
        ['/demo/operator', 'Очередь', 'operator-queue'],
        ['/missing', 'Страница не найдена', 'not-found'],
      ]) {
        await page.goto(path);
        await expect(page.getByRole('heading', { name: heading, exact: true })).toBeVisible();
        await expect(page.getByRole('link', { name: 'Support Desk' })).toBeVisible();
        await expect(page.locator('body')).toHaveCSS('background-color', backgroundColor);
        await expect(page.locator('body')).toHaveCSS('color', color);
        await expect(page.locator('body')).toHaveCSS('font-family', fontFamily);
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
        await page.screenshot({ path: testInfo.outputPath(`${filename}-${width}-${theme}.png`) });
      }
    }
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
  await (await workspacePicker(page)).selectOption('dark');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  const response = await page.request.get('/demo/operator');
  expect((await response.text()).match(/<html[^>]*>/)?.[0]).toContain('data-theme="dark"');

  await page.reload();
  await expect(await workspacePicker(page)).toHaveValue('dark');
  await page.goto('/missing');
  await expect(page.getByRole('combobox', { name: 'Тема' })).toHaveValue('dark');
  await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(20, 20, 20)');
  expect(hydrationErrors).toEqual([]);
});

test('system theme follows OS changes, while an explicit choice takes precedence', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('/');
  const theme = await workspacePicker(page);
  await expect(theme).toHaveValue('system');
  await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(20, 20, 20)');
  await page.emulateMedia({ colorScheme: 'light' });
  await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(250, 252, 254)');

  await page.emulateMedia({ colorScheme: 'dark' });
  await theme.selectOption('light');
  await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(250, 252, 254)');
  await theme.selectOption('system');
  await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(20, 20, 20)');
  await page.reload();
  await expect(await workspacePicker(page)).toHaveValue('system');
  await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(20, 20, 20)');
});

for (const [theme, canvas, surface] of [
  ['light', 'rgb(250, 252, 254)', 'rgb(252, 253, 255)'],
  ['dark', 'rgb(20, 20, 20)', 'rgb(30, 32, 34)'],
]) {
  test(`${theme} controls, messages, focus, and errors have sufficient contrast`, async ({ page }) => {
    await page.goto('/');
    const picker = await workspacePicker(page);
    await picker.selectOption(theme);
    await expect(page.locator('body')).toHaveCSS('background-color', canvas);
    await expect(picker).toHaveCSS('background-color', surface);
    const control = await getColors(picker);
    expect(contrast(control.color, surface)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(control.borderColor, surface)).toBeGreaterThanOrEqual(3);

    await page.keyboard.press('Escape');
    const messages = page.getByRole('list', { name: 'История сообщений' }).locator('article p');
    await expect(messages).toHaveCount(3);
    for (const message of await messages.all()) {
      const colors = await getColors(message);
      expect(contrast(colors.color, colors.backgroundColor)).toBeGreaterThanOrEqual(4.5);
    }

    const details = page.getByRole('group', { name: 'Представление диалога' }).getByRole('button', { name: 'Заявка' });
    await page.keyboard.press('Tab');
    await details.focus();
    await expect(details).toHaveCSS('outline-width', '2px');
    expect(contrast((await getColors(details)).outlineColor, surface)).toBeGreaterThanOrEqual(3);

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
