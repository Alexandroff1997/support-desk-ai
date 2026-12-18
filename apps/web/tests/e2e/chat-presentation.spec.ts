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
  await expect(page).toHaveURL(/\/(desk|help)$/);
  await page.goto(`/tickets/${ticketId}`);
}

test('header, history and composer occupy separate measured regions without overlap or blur', async ({ page }) => {
  await signIn(page);
  const history = page.getByRole('region', { name: 'История переписки' });
  const card = page.getByRole('region', { name: 'Детали заявки' });
  const capsule = page.locator('.composer-capsule');
  for (const [width, height] of [[320, 568], [390, 844], [768, 784], [1280, 900], [1920, 900]]) {
    await page.setViewportSize({ width, height });
    const layout = await page.evaluate(() => {
      const rect = (selector: string) => {
        const { top, bottom, left, right, height, width } = document.querySelector(selector)!.getBoundingClientRect();
        return { top, bottom, left, right, height, width };
      };
      return { header: rect('.chat-header-layer'), history: rect('.chat-history'), composer: rect('.chat-composer-layer') };
    });
    expect(layout.header.bottom).toBeLessThanOrEqual(layout.history.top + 1);
    expect(layout.history.bottom).toBeLessThanOrEqual(layout.composer.top + 1);
    expect(layout.header.height).toBeGreaterThan(0);
    expect(layout.history.height).toBeGreaterThan(0);
    expect(layout.composer.height).toBeGreaterThan(0);
    await expect(card).toHaveCSS('backdrop-filter', 'none');
    await expect(capsule).toHaveCSS('backdrop-filter', 'none');
    await expect(history).toBeVisible();
    await expect(page.getByRole('textbox', { name: 'Сообщение' })).toBeInViewport({ ratio: 1 });
  }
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
  test(`${email} keeps both message sides and draft text across viewport changes`, async ({ page }, testInfo) => {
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

    for (const width of [320, 375, 390, 430, 768, 1024, 1280, 1366, 1440, 1920, 2560] as const) {
      await page.setViewportSize({ width, height: 900 });
      const incoming = page.locator('article[data-direction=incoming] .bubble-text').first();
      const outgoing = page.locator('article[data-direction=outgoing] .bubble-text').first();
      await expect.poll(async () => {
        const left = (await incoming.boundingBox())!.x;
        const right = (await outgoing.boundingBox())!.x;
        return right > left + 20;
      }).toBe(true);
      await expect(page.locator('article[data-direction=incoming]:is([data-group-position=last],[data-group-position=single]) .bubble-avatar').first()).toBeVisible();
      await expect(page.locator('article[data-direction=outgoing] .bubble-avatar')).toHaveCount(0);
      await expect(page.locator('article[data-direction=incoming][data-group-position=first] .bubble-avatar')).toHaveCount(0);
      expect(await messages.locator('p').allTextContents()).toEqual(order);
      await expect(field).toHaveValue('Черновик при изменении ширины');
      await expect(field).toBeInViewport({ ratio: 1 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      if (width === 1920 || width === 390) {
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
  test(`${theme} long history stays clear of the header and composer while scrolling`, async ({ page }, testInfo) => {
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
    const header = page.locator('.chat-header-layer');
    const composer = page.locator('.chat-composer-layer');
    await expect(page.getByRole('article').last()).toBeInViewport({ ratio: 1 });
    await expect(composer).toBeInViewport({ ratio: 1 });
    const overlap = await history.evaluate((element) => {
      const area = element.getBoundingClientRect();
      const last = element.scrollHeight - element.clientHeight;
      if (last <= 0) throw new Error('Expected scrollable history');
      for (let offset = 0; offset <= last; offset += 24) {
        element.scrollTop = offset;
        for (const y of [area.top - 2, area.bottom + 2]) {
          if (document.elementFromPoint(area.left + area.width / 2, y)?.closest('.chat-history')) return true;
        }
      }
      return false;
    });
    expect(overlap).toBe(false);
    await expect(header).toHaveCSS('backdrop-filter', 'none');
    await expect(capsule).toHaveCSS('backdrop-filter', 'none');
    const ordered = await page.evaluate(() => {
      const header = document.querySelector('.chat-header-layer')!.getBoundingClientRect();
      const history = document.querySelector('.chat-history')!.getBoundingClientRect();
      const composer = document.querySelector('.chat-composer-layer')!.getBoundingClientRect();
      return header.bottom <= history.top + 1 && history.bottom <= composer.top + 1;
    });
    expect(ordered).toBe(true);
    await field.fill('Ответ во время чтения истории');
    await expect(field).toHaveValue('Ответ во время чтения истории');
    await expect(field).toHaveCSS('outline-style', 'none');
    await page.screenshot({ path: testInfo.outputPath(`clear-chat-${theme}.png`) });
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
      let background = style.backgroundColor;
      let parent = element.parentElement;
      while (parent && getComputedStyle(parent).backgroundColor === 'rgba(0, 0, 0, 0)') parent = parent.parentElement;
      if (parent) background = getComputedStyle(parent).backgroundColor;
      return { foreground: style.color, background };
    }));
    expect(new Set(colors.map((color) => color.foreground)).size).toBe(4);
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
