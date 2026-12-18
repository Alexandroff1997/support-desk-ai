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

async function createTicket(page: Page, subject: string) {
  await page.getByRole('link', { name: 'Написать в поддержку' }).click();
  await expect(page).toHaveURL(/\/tickets\/new$/);
  await page.getByRole('textbox', { name: 'Тема', exact: true }).fill(subject);
  await page.getByLabel('Описание').fill('Проверка доставки сообщения.');
  const category = page.getByLabel(/Категория/);
  await expect(category.locator('option').nth(1)).toBeAttached();
  await category.selectOption({ index: 1 });
  await page.getByRole('button', { name: 'Создать заявку' }).click();
  await expect(page).toHaveURL(/\/tickets\/[\da-f-]{36}$/i);
  return new URL(page.url()).pathname.split('/').at(-1)!;
}

function observeSocketMessages(page: Page, webOrigin: string) {
  const frames: string[] = [];
  page.on('websocket', (socket) => {
    const url = new URL(socket.url());
    if (url.host !== new URL(webOrigin).host || url.pathname !== '/socket.io') return;
    socket.on('framereceived', ({ payload }) => frames.push(String(payload)));
  });
  return frames;
}

async function readMessages(page: Page, ticketId: string) {
  const response = await page.request.get(`/api/tickets/${ticketId}/messages?limit=30`);
  expect(response.status()).toBe(200);
  return (await response.json()).items as Array<{ clientMessageId: string; text: string }>;
}

test('keeps the next draft when the socket delivers before the delayed POST response', async ({ browser, baseURL }, testInfo) => {
  const contexts: BrowserContext[] = [];
  const requestGate = Promise.withResolvers<void>();
  const responseGate = Promise.withResolvers<void>();
  const attempts: Array<{ clientMessageId: string; text: string }> = [];
  const customer = await createSignedInContext(browser, baseURL, 'customer1@example.test');
  contexts.push(customer.context);
  const frames = observeSocketMessages(customer.page, baseURL!);

  try {
    await expect(customer.page).toHaveURL(/\/help$/);
    const ticketId = await createTicket(customer.page, `FE06 socket before HTTP ${Date.now()}`);
    await expect.poll(() => frames.some((frame) => frame.startsWith('43') && frame.includes('"ok":true') && frame.includes(ticketId))).toBe(true);
    await customer.page.route(`**/api/tickets/${ticketId}/messages`, async (route) => {
      if (route.request().method() !== 'POST') return route.continue();
      attempts.push(route.request().postDataJSON() as { clientMessageId: string; text: string });
      await requestGate.promise;
      const response = await route.fetch();
      await responseGate.promise;
      await route.fulfill({ response });
    });

    const firstText = `First pending message ${Date.now()}`;
    const secondText = `Second draft while sending ${Date.now()}`;
    const composer = customer.page.getByRole('textbox', { name: 'Сообщение' });
    const send = customer.page.getByRole('button', { name: 'Отправить сообщение' });
    await composer.fill(firstText);
    await send.click({ clickCount: 2 });

    await expect(customer.page.getByText(firstText, { exact: true })).toBeVisible();
    await expect(customer.page.getByLabel('Отправляется', { exact: true })).toBeVisible();
    await expect(composer).toHaveValue('');
    await customer.page.screenshot({ path: testInfo.outputPath('sending-light.png') });
    await composer.fill(secondText);
    requestGate.resolve();

    await expect.poll(() => frames.some((frame) => frame.includes(firstText))).toBe(true);
    await expect(customer.page.getByText('Отправляется…', { exact: true })).toHaveCount(0);
    await expect(customer.page.getByText(firstText, { exact: true })).toHaveCount(1);
    const response = customer.page.waitForResponse((response) => response.request().method() === 'POST' && response.url().endsWith('/messages'));
    responseGate.resolve();
    expect((await response).ok()).toBe(true);
    await expect(composer).toHaveValue(secondText);
    await expect(customer.page.getByText(firstText, { exact: true })).toHaveCount(1);
    expect(attempts).toHaveLength(1);

    const updatedDraft = `${secondText} (edited)`;
    await composer.fill(updatedDraft);
    await send.click();
    await expect.poll(() => attempts.length).toBe(2);
    expect(attempts[1].text).toBe(updatedDraft);
    expect(attempts[1].clientMessageId).not.toBe(attempts[0].clientMessageId);
    await expect(customer.page.getByText(updatedDraft, { exact: true })).toHaveCount(1);
  } finally {
    requestGate.resolve();
    responseGate.resolve();
    await Promise.all(contexts.map((context) => context.close()));
  }
});

test('retries a committed POST with the same UUID before the delayed socket event arrives', async ({ page }, testInfo) => {
  const heldMessages: Array<() => void> = [];
  await page.routeWebSocket((url) => url.pathname === '/socket.io', (socket) => {
    const server = socket.connectToServer();
    server.onMessage((packet) => {
      if (String(packet).startsWith('42["message.created",')) heldMessages.push(() => socket.send(packet));
      else socket.send(packet);
    });
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page, 'customer2@example.test');
  await expect(page).toHaveURL(/\/help$/);
  await setTheme(page, 'dark');
  const initialSync = page.waitForResponse((response) => {
    const url = new URL(response.url());
    return url.pathname.endsWith('/messages') && url.searchParams.get('afterSeq') === '0' && response.ok();
  });
  const ticketId = await createTicket(page, `FE06 retry after timeout ${Date.now()}`);
  await initialSync;

  const attempts: Array<{ clientMessageId: string; text: string }> = [];
  await page.route(`**/api/tickets/${ticketId}/messages`, async (route) => {
    if (route.request().method() !== 'POST') return route.continue();
    attempts.push(route.request().postDataJSON() as { clientMessageId: string; text: string });
    const response = await route.fetch();
    if (attempts.length === 1) {
      expect(response.status()).toBe(201);
      await route.abort('timedout');
      return;
    }
    await route.fulfill({ response });
  });

  const text = `Persisted despite timeout ${Date.now()}`;
  const composer = page.getByRole('textbox', { name: 'Сообщение' });
  await composer.fill(text);
  await page.getByRole('button', { name: 'Отправить сообщение' }).click();
  await expect(page.getByText('Не удалось отправить', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Повторить' })).toBeVisible();
  await expect.poll(() => heldMessages.length).toBeGreaterThan(0);
  await page.screenshot({ path: testInfo.outputPath('retry-mobile-dark.png') });

  const retryResponse = page.waitForResponse((response) => response.request().method() === 'POST' && response.url().endsWith('/messages'));
  await page.getByRole('button', { name: 'Повторить' }).click();
  expect((await retryResponse).ok()).toBe(true);
  await expect(page.getByText('Отправляется…', { exact: true })).toHaveCount(0);
  await expect(page.getByText('Не удалось отправить', { exact: true })).toHaveCount(0);
  expect(attempts).toHaveLength(2);
  expect(attempts[1]).toEqual(attempts[0]);
  for (const send of heldMessages) send();
  await expect(page.getByText(text, { exact: true })).toHaveCount(1);

  const stored = (await readMessages(page, ticketId)).filter((message) => message.text === text);
  expect(stored).toHaveLength(1);
  expect(stored[0].clientMessageId).toBe(attempts[0].clientMessageId);
});
