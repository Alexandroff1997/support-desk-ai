import { setTheme } from '../helpers/set-theme';
import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';

const demoPassword = 'SupportDeskDemo123!';

async function signIn(page: Page, email: string) {
  await page.goto('/login');
  await page.getByLabel('Электронная почта').fill(email);
  await page.getByLabel('Пароль').fill(demoPassword);
  await page.getByRole('button', { name: 'Войти' }).click();
}

async function createSignedInContext(browser: Browser, baseURL: string | undefined, email: string) {
  const context = await browser.newContext({ baseURL });
  const page = await context.newPage();
  await signIn(page, email);
  return { context, page };
}

function observeSocket(page: Page, webOrigin: string) {
  const frames: string[] = [];
  page.on('websocket', (socket) => {
    const url = new URL(socket.url());
    if (url.host !== new URL(webOrigin).host || url.pathname !== '/socket.io') return;
    socket.on('framereceived', ({ payload }) => frames.push(String(payload)));
  });
  return frames;
}

async function createTicket(page: Page, subject: string) {
  await page.getByRole('link', { name: 'Написать в поддержку' }).click();
  await expect(page).toHaveURL(/\/tickets\/new$/);
  await page.getByRole('textbox', { name: 'Тема', exact: true }).fill(subject);
  await page.getByLabel('Описание').fill('Проверка синхронизации истории переписки.');
  const category = page.getByLabel(/Категория/);
  await expect(category.locator('option').nth(1)).toBeAttached();
  await category.selectOption({ index: 1 });
  await page.getByRole('button', { name: 'Создать заявку' }).click();
  await expect(page).toHaveURL(/\/tickets\/[\da-f-]{36}$/i);
  return new URL(page.url()).pathname.split('/').at(-1)!;
}

async function sendMessage(page: Page, text: string) {
  await page.getByRole('textbox', { name: 'Сообщение' }).fill(text);
  await page.getByRole('button', { name: 'Отправить сообщение' }).click();
  await expect(page.getByText(text, { exact: true })).toBeVisible();
}

test('delivers online messages over the socket and catches up after the customer reconnects', async ({ browser, baseURL }) => {
  const contexts: BrowserContext[] = [];
  const customer = await createSignedInContext(browser, baseURL, 'customer1@example.test');
  contexts.push(customer.context);
  const customerFrames = observeSocket(customer.page, baseURL!);
  const agentContext = await browser.newContext({ baseURL });
  contexts.push(agentContext);
  const agentPage = await agentContext.newPage();
  const agentFrames = observeSocket(agentPage, baseURL!);
  await signIn(agentPage, 'agent1@example.test');

  try {
    await expect(customer.page).toHaveURL(/\/help$/);
    await expect(agentPage).toHaveURL(/\/desk$/);

    const subject = `FE05 history ${Date.now()}`;
    const ticketId = await createTicket(customer.page, subject);
    const customerMessage = `online customer ${Date.now()}`;
    await sendMessage(customer.page, customerMessage);

    await agentPage.reload();
    const ticketRow = agentPage.getByRole('row').filter({ hasText: subject });
    await expect(ticketRow).toBeVisible();
    await ticketRow.getByRole('button', { name: 'Взять в работу' }).click();
    await expect(agentPage).toHaveURL(new RegExp(`/tickets/${ticketId}$`));
    await expect(agentPage.getByText(customerMessage, { exact: true })).toBeVisible();

    // Both participants are in the same real ticket before sending the live event.
    const subscriptionAcks = (frames: string[]) => frames.filter((frame) =>
      frame.startsWith('43') && frame.includes('"ok":true') && frame.includes(ticketId));
    await expect.poll(() => subscriptionAcks(agentFrames).length).toBe(1);
    await expect.poll(() => subscriptionAcks(customerFrames).length).toBe(1);
    const liveMessage = `socket customer ${Date.now()}`;
    await sendMessage(customer.page, liveMessage);
    await expect(agentPage.getByText(liveMessage, { exact: true })).toBeVisible();
    await expect.poll(() => agentFrames.some((frame) => frame.includes(liveMessage))).toBe(true);

    await customer.context.setOffline(true);
    const offlineMessages = Array.from({ length: 32 }, (_, index) => `offline catch-up message ${index + 1}`);
    for (const text of offlineMessages) {
      const response = await agentPage.request.post(`/api/tickets/${ticketId}/messages`, {
        headers: { Origin: baseURL! },
        data: { clientMessageId: crypto.randomUUID(), text },
      });
      expect(response.status()).toBe(201);
    }
    await expect(customer.page.getByText(offlineMessages[0], { exact: true })).toHaveCount(0);

    const secondPage = customer.page.waitForResponse((response) => {
      const url = new URL(response.url());
      return url.pathname === `/api/tickets/${ticketId}/messages` && Number(url.searchParams.get('afterSeq')) === 32 && response.ok();
    });
    await customer.context.setOffline(false);
    await secondPage;
    await expect.poll(() => subscriptionAcks(customerFrames).length).toBe(2);
    for (const text of offlineMessages) {
      await expect(customer.page.getByText(text, { exact: true })).toBeVisible({ timeout: 15_000 });
      await expect(customer.page.getByText(text, { exact: true })).toHaveCount(1);
    }
    await expect(customer.page.getByText(liveMessage, { exact: true })).toHaveCount(1);
  } finally {
    await Promise.all(contexts.map((context) => context.close()));
  }
});

test('loads older history on mobile while keeping the first visible message anchored', async ({ page, baseURL }, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page, 'customer2@example.test');
  await expect(page).toHaveURL(/\/help$/);

  const ticketId = await createTicket(page, `FE05 mobile history ${Date.now()}`);
  const prefix = `history page ${Date.now()}`;
  const responses = [];
  for (let index = 0; index < 35; index += 1) {
    responses.push(await page.request.post(`/api/tickets/${ticketId}/messages`, {
      headers: { Origin: baseURL! },
      data: { clientMessageId: crypto.randomUUID(), text: `${prefix} ${index + 1}` },
    }));
  }
  expect(responses.map((response) => response.status())).toEqual(Array(35).fill(201));

  await page.reload();
  const history = page.getByRole('region', { name: 'История переписки' });
  const oldestVisible = page.getByText(`${prefix} 6`, { exact: true });
  await expect(oldestVisible).toBeVisible();
  await expect(page.getByText(`${prefix} 5`, { exact: true })).toHaveCount(0);
  await history.evaluate((element) => { element.scrollTop = 0; });
  const beforeTop = await oldestVisible.evaluate((element) => element.getBoundingClientRect().top);

  await history.getByRole('button', { name: 'Загрузить ранние сообщения' }).click();

  await expect(page.getByText(`${prefix} 5`, { exact: true })).toBeVisible();
  await expect(page.getByText(`${prefix} 6`, { exact: true })).toHaveCount(1);
  await expect.poll(async () => Math.abs(
    (await oldestVisible.evaluate((element) => element.getBoundingClientRect().top)) - beforeTop,
  )).toBeLessThan(3);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);

  const composer = page.getByRole('textbox', { name: 'Сообщение' });
  await composer.fill('Текст остаётся при смене темы');
  await page.getByRole('button', { name: 'Открыть меню' }).click();
  await expect(page.getByRole('dialog', { name: 'Меню' })).toBeVisible();
  await page.keyboard.press('Escape');
  await setTheme(page, 'dark');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(composer).toHaveValue('Текст остаётся при смене темы');
  await expect(oldestVisible).toHaveCount(1);
  await page.screenshot({ path: testInfo.outputPath('mobile-chat-dark.png') });
});
