import { expect, test, type Page } from '@playwright/test';

const operatorChat = '/demo/operator/33333333-3333-4333-8333-333333333333';

async function expectNoHorizontalOverflow(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
    await page.evaluate(() => window.innerWidth),
  );
}

for (const width of [320, 390, 768, 1024, 1280, 1440, 1920]) {
  test(`operator workspace uses the expected columns at ${width}px`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: width < 768 ? 844 : 900 });
    await page.goto(operatorChat);

    const sidebar = page.getByRole('complementary', { name: 'Заявки', includeHidden: true });
    const assistant = page.getByRole('complementary', { name: 'Помощник', includeHidden: true });
    const assistantTrigger = page.getByRole('button', { name: 'Помощник', includeHidden: true });
    const composer = page.getByRole('textbox', { name: 'Сообщение' });

    await expect(page.getByRole('heading', { name: 'Где мой заказ?' })).toBeVisible();
    await expect(composer).toBeInViewport({ ratio: 1 });
    if (width >= 1440) await expect(sidebar).toBeVisible();
    else await expect(sidebar).toBeHidden();
    if (width >= 1024) {
      await expect(assistant).toBeVisible();
      await expect(assistantTrigger).toBeHidden();
    } else {
      await expect(assistant).toBeHidden();
      await expect(assistantTrigger).toBeVisible();
    }
    await expectNoHorizontalOverflow(page);

    if ([390, 1280, 1920].includes(width)) {
      for (const theme of ['light', 'dark']) {
        await page.getByRole('combobox', { name: 'Тема' }).selectOption(theme);
        await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
        await page.screenshot({ path: testInfo.outputPath(`${width}-${theme}.png`) });
      }
    }
  });
}

test('customer sidebar appears on tablet and the operator queue switches from cards to a table', async ({ page }) => {
  await page.setViewportSize({ width: 767, height: 900 });
  await page.goto('/');
  const sidebar = page.getByRole('complementary', { name: 'Заявки', includeHidden: true });
  await expect(sidebar).toBeHidden();
  await page.setViewportSize({ width: 768, height: 900 });
  await expect(sidebar).toBeVisible();
  await expect(page.getByText('Демонстрационный черновик')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Помощник' })).toHaveCount(0);

  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('link', { name: 'Режим оператора' }).click();
  await page.getByRole('link', { name: 'Очередь' }).click();
  await expect(page.getByRole('heading', { name: 'Очередь' })).toBeVisible();
  await expect(page.getByRole('table')).toBeHidden();
  await expect(page.getByRole('link', { name: 'Где мой заказ?' })).toBeVisible();
  await page.setViewportSize({ width: 768, height: 900 });
  await expect(page.getByRole('table', { name: 'Заявки' })).toBeVisible();
  await page.getByRole('link', { name: 'Как оформить возврат?' }).click();
  await expect(page.getByText('Сообщений пока нет')).toBeVisible();
  await expectNoHorizontalOverflow(page);
});

test('assistant dialog confines focus and restores it on close or expansion', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(operatorChat);
  const trigger = page.getByRole('button', { name: 'Помощник' });
  const dialog = page.getByRole('dialog', { name: 'Помощник' });
  await trigger.focus();
  await page.keyboard.press('Enter');
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText('Демонстрационный черновик')).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Закрыть' })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(dialog.getByRole('button', { name: 'Закрыть' })).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(dialog.getByRole('button', { name: 'Закрыть' })).toBeFocused();
  await page.screenshot({ path: testInfo.outputPath('assistant-dialog.png') });
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(trigger).toBeFocused();

  await trigger.click();
  await expect(dialog).toBeVisible();
  await page.setViewportSize({ width: 1024, height: 900 });
  await expect(dialog).toBeHidden();
  await expect(page.getByRole('heading', { name: 'Помощник' })).toBeFocused();
});

test.describe('touch viewport', () => {
  test.use({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });

  test('the same draft field survives theme changes, wider layout, and a short mobile viewport', async ({ page }) => {
    await page.goto(operatorChat);
    const composer = page.getByRole('textbox', { name: 'Сообщение' });
    await composer.fill('Проверяю ожидаемую дату доставки.');
    const field = await composer.elementHandle();
    await page.getByRole('combobox', { name: 'Тема' }).selectOption('dark');
    await page.setViewportSize({ width: 1440, height: 900 });
    await expect(composer).toHaveValue('Проверяю ожидаемую дату доставки.');
    expect(await composer.evaluate((element, previous) => element === previous, field)).toBe(true);
    await page.setViewportSize({ width: 390, height: 450 });
    await composer.tap();
    await expect(composer).toBeInViewport({ ratio: 1 });
    await expect(composer).toHaveValue('Проверяю ожидаемую дату доставки.');
    await expectNoHorizontalOverflow(page);
  });
});

test.describe('reflow at a 200% effective scale', () => {
  test.use({ viewport: { width: 640, height: 450 }, deviceScaleFactor: 2 });

  test('the workspace fits a 1280px screen at twice the scale', async ({ page }, testInfo) => {
    await page.goto(operatorChat);
    await expect(page.getByRole('textbox', { name: 'Сообщение' })).toBeInViewport({ ratio: 1 });
    await expect(page.getByRole('button', { name: 'Помощник' })).toBeVisible();
    await expectNoHorizontalOverflow(page);
    await page.screenshot({ path: testInfo.outputPath('reflow-200-percent.png') });
  });
});
