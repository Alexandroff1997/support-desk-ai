import { setTheme } from '../helpers/set-theme';
import { demoDraft, demoMessages, demoTickets } from '../fixtures/ticket-data';
import { expect, type Page } from '@playwright/test';
import { test } from './fixtures';

const ticketId = '33333333-3333-4333-8333-333333333333';
const emptyTicketId = '33333333-3333-4333-8333-333333333335';
const emptyTicketSubject = 'Как изменить адрес?';
const operatorChat = `/tickets/${ticketId}`;
const suggestion = 'Ожидаем доставку 10 декабря.';

async function loginAsAgent(page: Page) {
  await page.goto('/login');
  await page.getByLabel('Электронная почта').fill('agent1@example.test');
  await page.getByLabel('Пароль').fill('SupportDeskDemo123!');
  await page.getByRole('button', { name: 'Войти' }).click();
  await expect(page).toHaveURL(/\/desk$/);
}

async function expectNoOverflow(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
}

for (const width of [320, 360, 390, 430, 768, 1024, 1280, 1920]) {
  test(`conversation fits a ${width}px viewport`, async ({ page }) => {
    await page.setViewportSize({ width, height: 784 });
    await loginAsAgent(page);
    await page.goto(operatorChat);
    await expect(page.getByRole('heading', { name: 'Где мой заказ?' })).toBeVisible();
    await expect(page.getByRole('article')).toHaveCount(3);
    await expect(page.getByRole('textbox', { name: 'Сообщение' })).toBeInViewport({ ratio: 1 });
    await expect(page.getByRole('button', { name: 'Отправить сообщение' })).toBeInViewport({ ratio: 1 });
    const card = page.getByRole('region', { name: 'Детали заявки' });
    await expect(card.getByRole('button', { name: 'Отметить, что ответ дан' })).toBeVisible();
    await expect(card.getByRole('button', { name: 'Закрыть заявку' })).toBeVisible();
    await expect(page.getByRole('group', { name: 'Представление диалога' })).toHaveCount(0);
    if (width < 832) {
      await expect(page.getByRole('button', { name: 'ИИ-черновик' })).toHaveAttribute('aria-expanded', 'false');
    } else {
      await expect(page.getByRole('link', { name: emptyTicketSubject })).toBeVisible();
    }
    await expectNoOverflow(page);
  });
}

test('reference views', async ({ page, context, baseURL }, testInfo) => {
  await loginAsAgent(page);
  for (const theme of ['light', 'dark']) {
    await context.addCookies([{ name: 'theme', value: theme, url: baseURL! }]);
    for (const device of ['desktop', 'mobile']) {
      await page.setViewportSize({
        width: device === 'desktop' ? (theme === 'light' ? 1300 : 1285) : (theme === 'light' ? 420 : 438),
        height: theme === 'light' ? 784 : 790,
      });
      await page.goto(operatorChat);
      await expect(page.getByText('А в какой день ждать?')).toBeInViewport({ ratio: 1 });
      await expect(page.getByRole('button', { name: 'Отправить сообщение' })).toBeInViewport({ ratio: 1 });
      await page.screenshot({ path: testInfo.outputPath(`${device}-${theme}.png`) });
    }
  }
});

test('ticket details preserve the reply, selecting a different conversation resets it', async ({ page }) => {
  await loginAsAgent(page);
  await page.goto(operatorChat);
  const field = page.getByRole('textbox', { name: 'Сообщение' });
  await field.fill('Начало. Конец.');
  await page.getByRole('button', { name: 'Вставить в ответ' }).click();
  await expect(field).toHaveValue('Начало. Конец.');
  await page.getByRole('button', { name: 'Заменить ответ' }).click();
  await expect(field).toBeFocused();
  await expect(field).toHaveValue(suggestion);
  const card = page.getByRole('region', { name: 'Детали заявки' });
  const description = card.getByText('Описание', { exact: true });
  const history = page.getByRole('region', { name: 'История переписки' });
  await expect(card.getByRole('button', { name: 'Закрыть заявку' })).toBeVisible();
  await expect(card.getByText('В работе', { exact: true })).toBeVisible();
  await description.click();
  await expect(card.getByText(demoTickets[0].description, { exact: true })).toBeVisible();
  await expect(history).toBeVisible();
  await expect(field).toBeVisible();
  await description.click();
  await expect(field).toHaveValue(suggestion);
  await page.getByRole('link', { name: emptyTicketSubject }).click();
  await expect(page.getByRole('heading', { name: 'Сообщений пока нет' })).toBeVisible();
  await expect(field).toHaveValue('');
  await expect(page.getByText(suggestion)).toHaveCount(0);
  await expect(page.getByText(/Заказ №1042/)).toHaveCount(0);
});

test('mobile menu, conversation list and assistant work from a direct link', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 784 });
  await loginAsAgent(page);
  await page.goto(operatorChat);
  const menu = page.getByRole('button', { name: 'Открыть меню' });
  await menu.click();
  await page.keyboard.press('Escape');
  await expect(menu).toBeFocused();
  const card = page.getByRole('region', { name: 'Детали заявки' });
  const description = card.getByText('Описание', { exact: true });
  await description.focus();
  await page.keyboard.press('Enter');
  await expect(card.getByText(demoTickets[0].description, { exact: true })).toBeVisible();
  await expect(card.getByText('В работе', { exact: true })).toBeVisible();
  await expect(page.getByRole('region', { name: 'История переписки' })).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(card.getByText(demoTickets[0].description, { exact: true })).toBeHidden();
  const toggle = page.getByRole('button', { name: 'ИИ-черновик' });
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  const draft = page.getByRole('dialog', { name: 'ИИ-черновик' });
  await draft.getByRole('button', { name: 'Вставить в ответ' }).click();
  await expect(page.getByRole('textbox', { name: 'Сообщение' })).toHaveValue(suggestion);
  await expect(page.getByRole('textbox', { name: 'Сообщение' })).toBeFocused();
  await expect(draft).toBeHidden();
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await page.getByRole('link', { name: 'К списку диалогов' }).click();
  await expect(page.getByRole('heading', { name: 'Назначенные мне' })).toBeVisible();
  await page.getByRole('link', { name: 'Очередь' }).click();
  await expect(page.getByRole('heading', { name: 'Очередь' })).toBeVisible();
  await page.getByRole('link', { name: 'Как оформить возврат?' }).click();
  await expect(page.getByRole('heading', { name: 'Сообщений пока нет' })).toBeVisible();
});

test('an older assistant draft cannot replace a reply to the latest message', async ({ page }) => {
  await page.route(`**/api${operatorChat}/draft`, (route) => route.fulfill({
    json: { draft: { ...demoDraft, sourceMessageId: demoMessages[0].id, triggerSeq: demoMessages[0].seq } },
  }));
  await loginAsAgent(page);
  await page.goto(operatorChat);
  const field = page.getByRole('textbox', { name: 'Сообщение' });
  await field.fill('Ответ на последнее сообщение');
  await expect(page.getByText('Черновик устарел')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Вставить в ответ' })).toBeDisabled();
  await expect(field).toHaveValue('Ответ на последнее сообщение');
});

test('short touch viewport keeps the multiline reply available across resize and theme changes', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 784 });
  await loginAsAgent(page);
  await page.goto(operatorChat);
  const field = page.getByRole('textbox', { name: 'Сообщение' });
  const reply = 'Длинная строка текста\n'.repeat(12);
  await field.fill(reply);
  await setTheme(page, 'dark');
  await page.setViewportSize({ width: 1280, height: 784 });
  await expect(field).toHaveValue(reply);
  await page.setViewportSize({ width: 390, height: 450 });
  await field.focus();
  await expect(field).toBeInViewport({ ratio: 1 });
  await expectNoOverflow(page);
});

test('customer view hides assistant access and operator queue keeps its table', async ({ page }) => {
  await page.goto('/login');
  await page.getByLabel('Электронная почта').fill('customer1@example.test');
  await page.getByLabel('Пароль').fill('SupportDeskDemo123!');
  await page.getByRole('button', { name: 'Войти' }).click();
  await expect(page).toHaveURL(/\/help$/);
  await page.goto(operatorChat);
  await expect(page.getByText('ИИ-черновик')).toHaveCount(0);
  await expect(page.getByRole('article').first()).toHaveAccessibleName(/^Клиент,/);
  await page.getByRole('button', { name: 'Профиль и настройки' }).click();
  await page.getByRole('dialog', { name: 'Профиль и настройки' }).getByRole('button', { name: 'Выйти' }).click();
  await expect(page).toHaveURL(/\/login$/);
  await loginAsAgent(page);
  await page.goto('/desk');
  await expect(page.getByRole('table', { name: 'Заявки' })).toBeVisible();
});

test('a reply is sent through the HTTP API', async ({ page }) => {
  await loginAsAgent(page);
  await page.goto(operatorChat);
  const field = page.getByRole('textbox', { name: 'Сообщение' });
  const send = page.getByRole('button', { name: 'Отправить сообщение' });
  await field.fill('Ответ из браузерного теста');
  await send.click();
  await expect(page.getByRole('article').last()).toContainText('Ответ из браузерного теста');
  await expect(field).toHaveValue('');
  await expect(page.getByRole('status').filter({ hasText: 'Сообщение отправлено.' })).toBeVisible();
  await expect(page.getByRole('status').filter({ hasText: 'Сообщение отправлено.' })).toBeHidden({ timeout: 6000 });
  await field.fill('Ещё одно сообщение');
  await send.click();
  await expect(page.getByRole('status').filter({ hasText: 'Сообщение отправлено.' })).toBeVisible();
});

test('a reply remains editable after an unavailable send', async ({ page }) => {
  await loginAsAgent(page);
  await page.goto(operatorChat);
  const field = page.getByRole('textbox', { name: 'Сообщение' });
  const send = page.getByRole('button', { name: 'Отправить сообщение' });
  await field.fill('Ответ');
  await field.press('Shift+Enter');
  await expect(field).toHaveValue('Ответ\n');
  await page.route(`**/api/tickets/${ticketId}/messages`, (route) => route.request().method() === 'POST'
    ? route.fulfill({
        status: 503,
        contentType: 'application/json',
        body: JSON.stringify({ code: 'SERVICE_UNAVAILABLE', message: 'Unavailable' }),
      })
    : route.continue());
  await send.click();
  await expect(page.getByRole('article').last()).toContainText('Ответ');
  await expect(page.getByRole('status').filter({ hasText: /неотправленное сообщение/i })).toBeVisible();
  await field.fill('Следующий ответ');
  await expect(field).toHaveValue('Следующий ответ');
});

test('long subjects and unbroken message text wrap within a phone', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 720 });
  await loginAsAgent(page);
  await page.goto(operatorChat);
  const title = page.getByRole('heading', { name: 'Где мой заказ?' });
  await title.evaluate((element) => { element.textContent = 'Очень длинная тема обращения '.repeat(5); });
  const message = page.getByRole('article').first().locator('p');
  await message.evaluate((element) => { element.textContent = 'https://example.com/' + 'x'.repeat(600); });
  await expectNoOverflow(page);
  expect(await message.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
  await page.getByRole('article').last().scrollIntoViewIfNeeded();
  await expect(page.getByRole('article').last()).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole('button', { name: 'Отправить сообщение' })).toBeInViewport({ ratio: 1 });
});

test('expanded draft and the last reply remain reachable with the phone keyboard taking space', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 420 });
  await loginAsAgent(page);
  await page.goto(operatorChat);
  await page.getByRole('button', { name: 'ИИ-черновик' }).click();
  const draft = page.getByRole('dialog', { name: 'ИИ-черновик' });
  await expect(draft).toBeInViewport({ ratio: 1 });
  await expect(draft.getByRole('button', { name: 'Вставить в ответ' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(draft).toBeHidden();
  await expect(page.getByRole('button', { name: 'ИИ-черновик' })).toBeFocused();
  const field = page.getByRole('textbox', { name: 'Сообщение' });
  await field.fill('Строка ответа\n'.repeat(10));
  await expect(field).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole('button', { name: 'Отправить сообщение' })).toBeInViewport({ ratio: 1 });
  await page.setViewportSize({ width: 390, height: 784 });
  await page.getByRole('article').last().scrollIntoViewIfNeeded();
  await expect(page.getByRole('article').last()).toBeInViewport({ ratio: 1 });
});

test.describe('touch keyboard', () => {
  test.use({
    viewport: { width: 390, height: 784 },
    hasTouch: true,
    // Firefox supports touch emulation but has no isMobile viewport mode.
    isMobile: async ({ browserName }, runTest) => { await runTest(browserName !== 'firefox'); },
  });

  test('Enter starts a line and choosing a recent ticket restores menu focus', async ({ page }) => {
    await loginAsAgent(page);
    await page.goto(operatorChat);
    const field = page.getByRole('textbox', { name: 'Сообщение' });
    await field.fill('Первая строка');
    await field.press('Enter');
    await expect(field).toHaveValue('Первая строка\n');
    const menu = page.getByRole('button', { name: 'Открыть меню' });
    await menu.tap();
    await page.getByRole('dialog', { name: 'Меню' }).getByRole('link', { name: emptyTicketSubject }).tap();
    await expect(page).toHaveURL(`/tickets/${emptyTicketId}`);
    await expect(page.getByRole('heading', { name: emptyTicketSubject })).toBeVisible();
    await expect(menu).toBeFocused();
    await expect(page.getByRole('textbox', { name: 'Сообщение' })).toHaveValue('');
  });
});

test('short screens keep the last message readable while editing below expanded details', async ({ page }) => {
  await loginAsAgent(page);
  await page.goto(operatorChat);
  await page.getByText('Описание', { exact: true }).click();
  await page.getByRole('textbox', { name: 'Сообщение' }).fill('Строка текста\n'.repeat(10));
  const history = page.getByRole('region', { name: 'История переписки' });

  for (const [width, height] of [[320, 568], [390, 450], [667, 375], [844, 390], [1024, 600]]) {
    await page.setViewportSize({ width, height });
    await expect.poll(() => history.evaluate((region) => {
      const header = document.querySelector('.chat-heading')!.getBoundingClientRect();
      const composer = document.querySelector('.chat-composer-layer')!.getBoundingClientRect();
      const last = region.querySelector('.message-row:last-child article')!;
      const box = last.getBoundingClientRect();
      return box.top >= header.bottom && box.bottom <= composer.top;
    }), { message: `Latest message is visible at ${width}×${height}` }).toBe(true);
    await expect(page.getByRole('textbox', { name: 'Сообщение' })).toBeInViewport({ ratio: 1 });
    await expectNoOverflow(page);
  }
});

test('the mobile recent-ticket menu opens at 320px', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await loginAsAgent(page);
  await page.goto(operatorChat);
  const menu = page.getByRole('button', { name: 'Открыть меню' });
  const brand = page.getByRole('link', { name: 'Рядом' });
  expect(Math.abs((await menu.boundingBox())!.y - (await brand.boundingBox())!.y)).toBeLessThan(4);
  await menu.click();
  await expect(page.getByRole('dialog', { name: 'Меню' })).toBeVisible();
  await expect(page.getByRole('dialog', { name: 'Меню' }).getByRole('searchbox', { name: 'Поиск по недавним заявкам' })).toBeVisible();
});

test('keyboard users can skip recent tickets and see focus on the reply capsule', async ({ page }) => {
  await loginAsAgent(page);
  await page.goto(operatorChat);
  await page.keyboard.press('Tab');
  const skip = page.getByRole('link', { name: 'К переписке' });
  await expect(skip).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('region', { name: 'История переписки' })).toBeFocused();
  const field = page.getByRole('textbox', { name: 'Сообщение' });
  await field.focus();
  await expect(page.locator('.composer-capsule')).toHaveCSS('outline-style', 'solid');
});

test('form fields, ticket links and bot actions keep a 44px touch target', async ({ page }) => {
  await page.goto('/login');
  const height = (selector: string) => page.locator(selector).evaluateAll((elements) =>
    Math.min(...elements.map((element) => element.getBoundingClientRect().height)));
  expect.soft(await height('input')).toBeGreaterThanOrEqual(44);
  await page.getByLabel('Электронная почта').fill('customer1@example.test');
  await page.getByLabel('Пароль').fill('SupportDeskDemo123!');
  await page.getByRole('button', { name: 'Войти' }).click();
  await expect(page).toHaveURL(/\/help$/);
  await expect(page.getByRole('heading', { name: /Чем помочь/ })).toBeVisible();
  await page.goto('/tickets');
  await expect(page.getByRole('table').getByRole('link').first()).toBeVisible();
  expect.soft(await height('table a')).toBeGreaterThanOrEqual(44);
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto('/tickets/new');
  expect.soft(await height('select')).toBeGreaterThanOrEqual(44);
  await page.goto(`/tickets/${demoTickets[2].id}`);
  await expect(page.getByRole('button', { name: 'Да, вопрос решён' })).toBeVisible();
  expect(await height('.bot-controls button, .bot-quick-actions button')).toBeGreaterThanOrEqual(44);
});

test('ticket and source summaries keep a 44px touch target in both chat layouts', async ({ page }) => {
  await loginAsAgent(page);
  await page.goto(operatorChat);
  for (const width of [832, 390]) {
    await page.setViewportSize({ width, height: 780 });
    const description = page.getByText('Описание', { exact: true });
    expect.soft(await description.evaluate((element) => element.getBoundingClientRect().height)).toBeGreaterThanOrEqual(44);
    if (width === 390) await page.getByRole('button', { name: 'ИИ-черновик' }).click();
    const sources = page.getByText('Источники', { exact: true });
    await expect(sources).toBeVisible();
    expect.soft(await sources.evaluate((element) => element.getBoundingClientRect().height)).toBeGreaterThanOrEqual(44);
  }
});

test('inserting at the caret preserves both sides of the reply on desktop and phone', async ({ page }) => {
  await loginAsAgent(page);
  await page.goto(operatorChat);
  const field = page.getByRole('textbox', { name: 'Сообщение' });
  for (const width of [1280, 320]) {
    await page.setViewportSize({ width, height: 720 });
    await field.fill('Начало. Конец.');
    await field.evaluate((input: HTMLTextAreaElement) => input.setSelectionRange(8, 8));
    if (width === 320) await page.getByRole('button', { name: 'ИИ-черновик' }).click();
    await page.getByRole('button', { name: 'Вставить в ответ' }).click();
    await page.getByRole('button', { name: 'Вставить у курсора' }).click();
    await expect(field).toHaveValue(`Начало. ${suggestion}Конец.`);
    await expect(field).toBeFocused();
    await expect(page.getByRole('article')).toHaveCount(3);
  }
});

test('the reason for read-only access fits inside the disabled composer', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 480 });
  await loginAsAgent(page);
  await page.goto(`/tickets/${demoTickets[1].id}`);
  const field = page.getByRole('textbox', { name: 'Сообщение' });
  await expect(field).toBeDisabled();
  await expect(field).toHaveAccessibleDescription(/назначенный оператор/);
  expect(await field.evaluate((input) => input.scrollHeight - input.clientHeight)).toBeLessThanOrEqual(1);
});

test('long sources do not collapse the draft body inside a short dialog', async ({ page }) => {
  await page.setViewportSize({ width: 667, height: 320 });
  await page.route(`**/api${operatorChat}/draft`, (route) => route.fulfill({
    json: { draft: {
      ...demoDraft,
      text: 'Подробный ответ. '.repeat(130),
      citations: [1, 2, 3].map((id) => ({
        title: `Документ ${id}`, sourceId: `order-${id}`, excerpt: 'Источник с разъяснениями. '.repeat(14),
      })),
    } },
  }));
  await loginAsAgent(page);
  await page.goto(operatorChat);
  await page.getByRole('button', { name: 'ИИ-черновик' }).click();
  const dialog = page.getByRole('dialog', { name: 'ИИ-черновик' });
  const body = dialog.locator('.ai-draft__text');
  expect(await body.evaluate((element) => element.scrollHeight - element.clientHeight)).toBeLessThanOrEqual(1);
  await dialog.getByRole('button', { name: 'Вставить в ответ' }).click();
  await expect(page.getByRole('textbox', { name: 'Сообщение' })).toBeFocused();
});

test('failure recovery and a draft leave the next reply and send button onscreen', async ({ page }) => {
  await page.setViewportSize({ width: 667, height: 320 });
  await page.route(`**/api${operatorChat}/draft`, (route) => route.fulfill({
    json: { draft: { ...demoDraft, text: 'Подробный ответ. '.repeat(130) } },
  }));
  await loginAsAgent(page);
  await page.goto(operatorChat);
  await page.route(`**/api${operatorChat}/messages`, (route) =>
    route.fulfill({ status: 503, json: { code: 'SERVICE_UNAVAILABLE', message: 'Unavailable' } }));
  const field = page.getByRole('textbox', { name: 'Сообщение' });
  const send = page.getByRole('button', { name: 'Отправить сообщение' });
  await field.fill('Неотправленный ответ');
  await send.click();
  const failed = page.getByRole('button', { name: 'К неотправленному сообщению' });
  await expect(failed).toBeVisible();
  await field.fill('Следующая строка\n'.repeat(12));
  await expect(send).toBeInViewport({ ratio: 1 });
  await expect(field).toBeInViewport({ ratio: 1 });
  await page.setViewportSize({ width: 832, height: 600 });
  await field.fill('Новый ответ');
  await expect(page.getByText('Есть неотправленное сообщение.', { exact: true })).toBeInViewport({ ratio: 1 });
  await expect(failed).toBeInViewport({ ratio: 1 });
  await failed.click();
  await expect(page.locator('.message-row').last()).toBeFocused();
});
