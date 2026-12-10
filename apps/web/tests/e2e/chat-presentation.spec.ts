import { expect, type Page } from '@playwright/test';
import { test } from './fixtures';
import { demoTickets } from '../fixtures/ticket-data';
import { ticketListResponseSchema } from '@support-desk/contracts';

const ticketId = '33333333-3333-4333-8333-333333333333';

async function signIn(page: Page, email = 'agent1@example.test') {
  await page.goto('/login');
  await page.getByLabel('Электронная почта').fill(email);
  await page.getByLabel('Пароль').fill('SupportDeskDemo123!');
  await page.getByRole('button', { name: 'Войти' }).click();
  await expect(page).toHaveURL(/\/(desk|tickets)$/);
  await page.goto(`/tickets/${ticketId}`);
}

test('the ticket card and composer overlay the scrollable chat from opposite sides', async ({ page }) => {
  await signIn(page);
  const history = page.getByRole('region', { name: 'История переписки' });
  const card = page.getByRole('region', { name: 'Детали заявки' });
  const capsule = page.locator('.composer-capsule');
  const historyBox = (await history.boundingBox())!;
  const cardBox = (await card.boundingBox())!;
  const capsuleBox = (await capsule.boundingBox())!;
  expect(cardBox.y).toBeGreaterThanOrEqual(historyBox.y);
  expect(cardBox.y + cardBox.height).toBeLessThan(capsuleBox.y);
  expect(capsuleBox.y + capsuleBox.height).toBeLessThanOrEqual(historyBox.y + historyBox.height);
  await expect(card).toHaveCSS('backdrop-filter', /blur\(/);
  const alpha = await card.evaluate((element) => {
    const context = document.createElement('canvas').getContext('2d')!;
    context.fillStyle = getComputedStyle(element).backgroundColor;
    context.fillRect(0, 0, 1, 1);
    return context.getImageData(0, 0, 1, 1).data[3];
  });
  expect(alpha).toBeGreaterThan(0);
  expect(alpha).toBeLessThan(255);
  const last = await page.getByRole('article').last().boundingBox();
  expect(last!.y + last!.height).toBeLessThan(capsuleBox.y);
});

test('consecutive messages form a compact group and regroup after a failed send is retried', async ({ page }, testInfo) => {
  await signIn(page);
  const field = page.getByRole('textbox', { name: 'Сообщение' });
  const send = page.getByRole('button', { name: 'Отправить сообщение' });
  for (const text of ['Первый ответ', 'Второй ответ', 'Третий ответ']) {
    await field.fill(text);
    await send.click();
    await expect(page.getByText(text, { exact: true })).toBeVisible();
  }
  const articles = page.getByRole('article');
  await expect(articles).toHaveCount(6);
  const group = articles.filter({ hasText: /Первый ответ|Второй ответ|Третий ответ/ });
  expect(await group.evaluateAll((elements) => elements.map((element) => element.getAttribute('data-group-position')))).toEqual(['first', 'middle', 'last']);
  const boxes = await group.evaluateAll((elements) => elements.map((element) => {
    const box = element.getBoundingClientRect();
    return { top: box.top, bottom: box.bottom };
  }));
  expect(boxes[1].top - boxes[0].bottom).toBeLessThanOrEqual(6);

  const gate = Promise.withResolvers<void>();
  await page.route(`**/api/tickets/${ticketId}/messages`, async (route) => {
    if (route.request().method() === 'POST') await gate.promise;
    await route.continue();
  });
  try {
    for (const text of ['Первый ожидающий ответ', 'Второй ожидающий ответ']) {
      await field.fill(text);
      await send.click();
    }
    const pending = articles.filter({ hasText: /Первый ожидающий ответ|Второй ожидающий ответ/ });
    await expect(pending.getByLabel('Отправляется', { exact: true })).toHaveCount(2);
    const pendingBoxes = await pending.locator('.bubble-text').evaluateAll((elements) => elements.map((element) => {
      const box = element.getBoundingClientRect();
      return { top: box.top, bottom: box.bottom };
    }));
    expect(pendingBoxes[1].top - pendingBoxes[0].bottom).toBeLessThanOrEqual(6);
  } finally {
    gate.resolve();
  }
  await expect(articles.filter({ hasText: /Первый ожидающий ответ|Второй ожидающий ответ/ }).getByLabel('Отправлено', { exact: true })).toHaveCount(2);
  await page.unroute(`**/api/tickets/${ticketId}/messages`);

  await page.route(`**/api/tickets/${ticketId}/messages`, (route) => route.request().method() === 'POST'
    ? route.fulfill({ status: 503, json: { code: 'SERVICE_UNAVAILABLE', message: 'Unavailable' } })
    : route.continue());
  await field.fill('Ответ с повторной отправкой');
  await send.click();
  const failed = articles.filter({ hasText: 'Ответ с повторной отправкой' });
  await expect(failed.getByText('Не удалось отправить', { exact: true })).toBeVisible();
  await expect(failed).toHaveAttribute('data-group-position', 'last');
  await expect(group.last()).toHaveAttribute('data-group-position', 'middle');
  await page.unroute(`**/api/tickets/${ticketId}/messages`);
  await failed.getByRole('button', { name: 'Повторить', exact: true }).click();
  await expect(failed.getByLabel('Отправлено', { exact: true })).toBeVisible();
  await expect(page.getByText('Ответ с повторной отправкой', { exact: true })).toHaveCount(1);
  await page.screenshot({ path: testInfo.outputPath('grouped-desktop.png') });
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByRole('textbox', { name: 'Сообщение' })).toBeInViewport({ ratio: 1 });
  await page.screenshot({ path: testInfo.outputPath('grouped-mobile.png') });
});

test('a customer sees their own messages on the outgoing side', async ({ page }) => {
  await signIn(page, 'customer1@example.test');
  await expect(page.getByRole('article').first()).toHaveAttribute('data-direction', 'outgoing');
  await expect(page.getByRole('article').nth(1)).toHaveAttribute('data-direction', 'incoming');
});

for (const email of ['agent1@example.test', 'customer1@example.test']) {
  test(`${email} switches between split sides and a wide left column without losing messages or input`, async ({ page }, testInfo) => {
    await signIn(page, email);
    const field = page.getByRole('textbox', { name: 'Сообщение' });
    for (const text of ['Первое сообщение перед расширением', 'Второе сообщение перед расширением']) {
      await field.fill(text);
      await page.getByRole('button', { name: 'Отправить сообщение' }).click();
      await expect(page.getByRole('article').last().getByLabel('Отправлено', { exact: true })).toBeVisible();
    }
    const messages = page.getByRole('article');
    const order = await messages.locator('p').allTextContents();
    await field.fill('Черновик при изменении ширины');

    for (const [width, wide] of [[1280, false], [1920, true], [2560, true], [390, false], [1920, true]] as const) {
      await page.setViewportSize({ width, height: 900 });
      const incoming = page.locator('article[data-direction=incoming] .bubble-text').first();
      const outgoing = page.locator('article[data-direction=outgoing] .bubble-text').first();
      await expect.poll(async () => {
        const left = (await incoming.boundingBox())!.x;
        const right = (await outgoing.boundingBox())!.x;
        return wide ? Math.abs(left - right) < 1 : right > left + 20;
      }).toBe(true);
      const lastAvatar = messages.last().locator('.bubble-avatar');
      if (wide) {
        await expect(lastAvatar).toBeVisible();
        await expect(messages.nth(3).locator('.bubble-avatar')).toBeHidden();
      } else {
        await expect(lastAvatar).toBeHidden();
      }
      expect(await messages.locator('p').allTextContents()).toEqual(order);
      await expect(field).toHaveValue('Черновик при изменении ширины');
      await expect(field).toBeInViewport({ ratio: 1 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      if (width === 2560 || width === 390) {
        await page.screenshot({ path: testInfo.outputPath(`alignment-${width}.png`) });
      }
    }
    await field.fill('Ответ после изменения ширины');
    await page.getByRole('button', { name: 'Отправить сообщение' }).click();
    await expect(messages.last()).toContainText('Ответ после изменения ширины');
    await expect(field).toHaveValue('');
  });
}

for (const [theme, width] of [['light', 1280], ['dark', 390]] as const) {
  test(`${theme} glass input blurs actual messages beneath it without intercepting scrolling`, async ({ page }, testInfo) => {
    await page.emulateMedia({ colorScheme: theme });
    await page.setViewportSize({ width, height: 844 });
    await signIn(page);
    const responses = await Promise.all(Array.from({ length: 35 }, (_, index) => page.request.post(`/api/tickets/${ticketId}/messages`, {
      headers: { Origin: new URL(page.url()).origin },
      data: { clientMessageId: crypto.randomUUID(), text: `Длинная переписка — сообщение ${index + 1}` },
    })));
    expect(responses.every((response) => response.status() === 201)).toBe(true);
    await page.reload();
    await expect(page.getByRole('article')).toHaveCount(38);
    const history = page.getByRole('region', { name: 'История переписки' });
    const field = page.getByRole('textbox', { name: 'Сообщение' });
    const capsule = page.locator('.composer-capsule');
    const lastBox = (await page.getByRole('article').last().boundingBox())!;
    expect(lastBox.y + lastBox.height).toBeLessThan((await capsule.boundingBox())!.y);

    const overlapping = await history.evaluate((element) => {
      const capsule = document.querySelector('.composer-capsule')!;
      const box = capsule.getBoundingClientRect();
      const bottom = element.scrollHeight - element.clientHeight;
      for (let offset = 24; offset < bottom; offset += 24) {
        element.scrollTop = bottom - offset;
        if ([...element.querySelectorAll('.bubble-text')].some((message) => {
          const rect = message.getBoundingClientRect();
          return rect.top < box.bottom && rect.bottom > box.top && rect.left < box.right && rect.right > box.left;
        })) return true;
      }
      return false;
    });
    expect(overlapping).toBe(true);
    const glass = await capsule.evaluate((element) => {
      const style = getComputedStyle(element);
      return { filter: style.backdropFilter, alpha: Number.parseFloat(style.backgroundColor.split(',').at(-1)!) };
    });
    expect(glass.filter).toContain('blur(');
    expect(glass.alpha).toBeGreaterThan(0);
    expect(glass.alpha).toBeLessThan(1);
    await field.fill('Ответ во время чтения истории');
    await expect(field).toHaveValue('Ответ во время чтения истории');
    await expect(field).toHaveCSS('outline-style', 'none');
    await page.screenshot({ path: testInfo.outputPath(`glass-${theme}.png`) });
  });

  test(`${theme} ticket statuses are distinct and readable`, async ({ page }, testInfo) => {
    await page.emulateMedia({ colorScheme: theme });
    await page.setViewportSize({ width: 1280, height: 844 });
    const summary = Object.fromEntries(Object.entries(demoTickets[0]).filter(([key]) => key !== 'description'));
    const items = ['open', 'in_progress', 'resolved', 'closed'].map((status, index) => ({
      ...summary, status, id: `33333333-3333-4333-8333-33333333333${index + 3}`, subject: `Обращение ${index + 1}`,
    }));
    const data = ticketListResponseSchema.parse({ items, nextCursor: null });
    await page.route('**/api/tickets/mine?*', (route) => route.fulfill({ json: data }));
    await signIn(page, 'customer1@example.test');
    await page.goto('/tickets');
    const statuses = page.getByRole('table', { name: 'Заявки' }).locator('.ticket-status');
    await expect(statuses).toHaveText(['Открыта', 'В работе', 'Ответ дан', 'Закрыта']);
    const colors = await statuses.evaluateAll((elements) => elements.map((element) => {
      const style = getComputedStyle(element);
      return { foreground: style.color, background: style.backgroundColor };
    }));
    expect(new Set(colors.map((color) => color.background)).size).toBe(4);
    for (const color of colors) {
      const luminance = (rgb: string) => {
        const [r, g, b] = rgb.match(/\d+/g)!.map(Number).map((channel) => {
          const value = channel / 255;
          return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
        });
        return 0.2126 * r + 0.7152 * g + 0.0722 * b;
      };
      const lightness = [luminance(color.foreground), luminance(color.background)].sort((a, b) => a - b);
      expect((lightness[1] + 0.05) / (lightness[0] + 0.05)).toBeGreaterThanOrEqual(4.5);
    }
    await page.screenshot({ path: testInfo.outputPath(`statuses-${theme}.png`) });
  });
}
