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
  await page.getByRole('button', { name: 'Открыть меню' }).click();
  await setTheme(page, 'dark');
  await page.keyboard.press('Escape');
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
  await expect(page).toHaveURL(/\/tickets$/);
  await page.goto(operatorChat);
  await expect(page.getByText('ИИ-черновик')).toHaveCount(0);
  await expect(page.getByRole('article').first()).toHaveAccessibleName(/^Клиент,/);
  await page.getByRole('complementary', { name: 'Навигация по диалогам' }).getByRole('button', { name: 'Выйти' }).click();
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
  const field = page.getByRole('textbox', { name: 'Сообщение' });
  await field.fill('Строка ответа\n'.repeat(10));
  await expect(field).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole('button', { name: 'Отправить сообщение' })).toBeInViewport({ ratio: 1 });
  await page.setViewportSize({ width: 390, height: 784 });
  await page.getByRole('article').last().scrollIntoViewIfNeeded();
  await expect(page.getByRole('article').last()).toBeInViewport({ ratio: 1 });
});

test.describe('touch keyboard', () => {
  test.use({ viewport: { width: 390, height: 784 }, isMobile: true, hasTouch: true });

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
