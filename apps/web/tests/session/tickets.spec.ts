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

test('links a customer order to the ticket and loads the next account’s orders', async ({ page: customer, browser, baseURL }) => {
  const agent = await browser.newPage({ baseURL });
  try {
    await signIn(customer, 'customer1@example.test');
    await customer.getByRole('link', { name: 'Написать в поддержку' }).click();
    const orders = customer.getByRole('combobox', { name: 'Заказ (необязательно)' });
    await expect(orders.getByRole('option', { name: /№1042/ })).toBeAttached();
    await expect(orders.getByRole('option', { name: /№1048/ })).toBeAttached();
    await expect(orders).toHaveValue('');
    await orders.selectOption('1042');

    const subject = `Заявка по заказу ${Date.now()}`;
    await customer.getByRole('textbox', { name: 'Тема', exact: true }).fill(subject);
    await customer.getByLabel('Описание').fill('Проверка привязки заказа.');
    await customer.getByRole('button', { name: 'Создать заявку' }).click();
    await expect(customer).toHaveURL(/\/tickets\/[\da-f-]{36}$/i);
    const ticketPath = new URL(customer.url()).pathname;

    await signIn(agent, 'agent1@example.test');
    const row = agent.getByRole('row').filter({ has: agent.locator(`a[href="${ticketPath}"]`) });
    await row.getByRole('button', { name: 'Взять в работу' }).click();
    await expect(agent.getByRole('heading', { name: subject })).toBeVisible();
    await expect(agent.getByRole('region', { name: 'Детали заявки' }).getByText('Заказ №1042', { exact: true })).toBeVisible();

    await customer.goto('/tickets');
    await customer.getByRole('button', { name: 'Профиль и настройки' }).click();
    await customer.getByRole('dialog', { name: 'Профиль и настройки' }).getByRole('button', { name: 'Выйти' }).click();
    await expect(customer).toHaveURL(/\/login$/);
    await signIn(customer, 'customer2@example.test');
    await customer.getByRole('link', { name: 'Написать в поддержку' }).click();
    await expect(orders.getByRole('option', { name: /№1051/ })).toBeAttached();
    await expect(orders.getByRole('option')).toHaveCount(2);
    await expect(orders).toHaveValue('');
  } finally {
    await agent.close();
  }
});

test('customer tickets stay private and only one operator can claim and close a ticket', async ({ browser, baseURL }, testInfo) => {
  const contexts: BrowserContext[] = [];
  let releasePost: (() => void) | undefined;
  const customer1 = await createSignedInContext(browser, baseURL, 'customer1@example.test');
  contexts.push(customer1.context);
  const customer2 = await createSignedInContext(browser, baseURL, 'customer2@example.test');
  contexts.push(customer2.context);
  const agent1 = await createSignedInContext(browser, baseURL, 'agent1@example.test');
  contexts.push(agent1.context);
  const agent2 = await createSignedInContext(browser, baseURL, 'agent2@example.test');
  contexts.push(agent2.context);

  try {
    await customer1.page.getByRole('link', { name: 'Мои заявки', exact: true }).click();
    await customer2.page.getByRole('link', { name: 'Мои заявки', exact: true }).click();
    await expect(customer1.page).toHaveURL(/\/tickets$/);
    await expect(customer1.page.getByRole('heading', { name: 'Мои заявки' })).toBeVisible();
    await expect(customer2.page).toHaveURL(/\/tickets$/);
    await expect(customer2.page.getByRole('heading', { name: 'Мои заявки' })).toBeVisible();
    await expect(agent1.page).toHaveURL(/\/desk$/);
    await expect(agent1.page.getByRole('heading', { name: 'Очередь', exact: true })).toBeVisible();
    await expect(agent2.page).toHaveURL(/\/desk$/);
    await expect(agent2.page.getByRole('heading', { name: 'Очередь', exact: true })).toBeVisible();

    const subject = `E2E заявка ${Date.now()}`;
    const description = 'Проверка полного сценария заявок через настоящий API.';
    await customer1.page.getByRole('link', { name: 'Новая заявка' }).click();
    await expect(customer1.page).toHaveURL(/\/tickets\/new$/);
    await customer1.page.getByRole('textbox', { name: 'Тема', exact: true }).fill(subject);
    await customer1.page.getByLabel('Описание').fill(description);
    const category = customer1.page.getByLabel(/Категория/);
    await expect(category.locator('option').nth(1)).toBeAttached();
    await category.selectOption({ index: 1 });
    await customer1.page.getByRole('button', { name: 'Создать заявку' }).click();
    await expect(customer1.page).toHaveURL(/\/tickets\/[\da-f-]{36}$/i);

    const ticketUrl = new URL(customer1.page.url());
    const ticketId = ticketUrl.pathname.split('/').at(-1)!;
    await expect(customer1.page.getByRole('heading', { name: subject })).toBeVisible();
    await customer1.page.getByRole('textbox', { name: 'Сообщение' }).fill('Первое сообщение клиента');
    await customer1.page.getByRole('button', { name: 'Отправить сообщение' }).click();
    await expect(customer1.page.getByText('Первое сообщение клиента', { exact: true })).toBeVisible();
    await expect(customer2.page.getByText(subject, { exact: true })).toHaveCount(0);
    await customer2.page.goto(`/tickets/${ticketId}`);
    await expect(customer2.page.getByText('Страница не найдена')).toBeVisible();

    await Promise.all([agent1.page.reload(), agent2.page.reload()]);

    const row1 = agent1.page.getByRole('row').filter({ hasText: subject });
    const row2 = agent2.page.getByRole('row').filter({ hasText: subject });
    await expect(row1).toBeVisible();
    await expect(row2).toBeVisible();
    await setTheme(agent1.page, 'dark');
    await agent1.page.screenshot({ path: testInfo.outputPath('queue-desktop-dark.png') });
    // Let both browsers start claiming before a queue event can remove the other row.
    const bothClaims = Promise.withResolvers<void>();
    let claimsStarted = 0;
    await Promise.all([agent1.page, agent2.page].map((page) =>
      page.route(`**/api/tickets/${ticketId}/claim`, async (route) => {
        if (++claimsStarted === 2) bothClaims.resolve();
        await bothClaims.promise;
        await route.continue();
      }, { times: 1 }),
    ));
    await Promise.all([
      row1.getByRole('button', { name: 'Взять в работу' }).click(),
      row2.getByRole('button', { name: 'Взять в работу' }).click(),
    ]);

    await expect.poll(() => [agent1.page.url(), agent2.page.url()].filter((url) => url.endsWith(`/tickets/${ticketId}`)).length).toBe(1);
    const winner = agent1.page.url().endsWith(`/tickets/${ticketId}`) ? agent1.page : agent2.page;
    const loser = winner === agent1.page ? agent2.page : agent1.page;
    await expect(winner).toHaveURL(new RegExp(`/tickets/${ticketId}$`));
    await expect(winner.getByText('Первое сообщение клиента', { exact: true })).toBeVisible();
    await expect(loser.getByText('Заявку уже взял другой оператор.')).toBeVisible();
    await expect(loser.getByRole('row').filter({ hasText: subject })).toHaveCount(0);

    const waitForClose = new Promise<void>((resolve) => { releasePost = resolve; });
    await customer1.page.route(`**/api/tickets/${ticketId}/messages`, async (route) => {
      await waitForClose;
      await route.continue();
    });
    const clientComposer = customer1.page.getByRole('textbox', { name: 'Сообщение' });
    await clientComposer.fill('Черновик во время закрытия');
    const requestStarted = customer1.page.waitForRequest((request) => request.url().endsWith('/messages') && request.method() === 'POST');
    await customer1.page.getByRole('button', { name: 'Отправить сообщение' }).click();
    await requestStarted;

    const operatorComposer = winner.getByRole('textbox', { name: 'Сообщение' });
    await operatorComposer.fill('Несохранённый ответ оператора');
    const details = winner.getByRole('region', { name: 'Детали заявки' });
    await expect(details).toBeVisible();
    await details.getByRole('button', { name: 'Закрыть заявку' }).click();
    await winner.getByRole('dialog', { name: 'Закрыть заявку?' }).getByRole('button', { name: 'Всё равно закрыть' }).click();
    await expect(operatorComposer).toBeDisabled();
    await expect(operatorComposer).toHaveValue('Несохранённый ответ оператора');
    await expect(winner.getByText('Заявка закрыта.', { exact: true })).toBeVisible();
    releasePost?.();
    await expect(clientComposer).toBeDisabled();
    await expect(clientComposer).toHaveValue('Черновик во время закрытия');
    await expect(customer1.page.getByText('Заявка изменилась. Текст сообщения сохранён.')).toBeVisible();
  } finally {
    releasePost?.();
    await Promise.all(contexts.map((context) => context.close()));
  }
});

test('both open conversations reflect resolution changes without a reload', async ({ page: customer, browser, baseURL }) => {
  const agent = await browser.newPage({ baseURL });
  try {
    await signIn(customer, 'customer1@example.test');
    await signIn(agent, 'agent1@example.test');
    await expect(customer).toHaveURL(/\/help$/);
    await expect(agent).toHaveURL(/\/desk$/);
    const headers = { Origin: baseURL! };
    const created = await customer.request.post('/api/tickets', {
      headers,
      data: { subject: 'Проверка статуса ответа', description: 'Клиент проверяет результат работы.' },
    });
    expect(created.status()).toBe(201);
    const { id } = await created.json();
    expect((await agent.request.post(`/api/tickets/${id}/claim`, { headers })).ok()).toBe(true);

    await Promise.all([agent.goto(`/tickets/${id}`), customer.goto(`/tickets/${id}`)]);
    await expect(customer.locator('.chat-heading').getByText('В работе', { exact: true })).toBeVisible();
    await agent.getByRole('textbox', { name: 'Сообщение' }).fill('Ответ оператора');
    await agent.getByRole('button', { name: 'Отправить сообщение' }).click();
    await expect(agent.getByText('Ответ оператора', { exact: true })).toBeVisible();
    await expect(agent.locator('.chat-heading').getByText('В работе', { exact: true })).toBeVisible();
    const answer = agent.getByRole('region', { name: 'Детали заявки' })
      .getByRole('button', { name: 'Отметить, что ответ дан' });
    await answer.click();
    await expect(agent.locator('.chat-heading').getByText('Ответ дан', { exact: true })).toBeVisible();

    await agent.getByRole('button', { name: 'Закрыть заявку', exact: true }).click();
    const confirmation = agent.getByRole('dialog', { name: 'Закрыть заявку?' });
    await expect(confirmation).toContainText('Клиент ещё не подтвердил');
    await confirmation.getByRole('button', { name: 'Отмена' }).click();

    await expect(customer.locator('.chat-heading').getByText('Ответ дан', { exact: true })).toBeVisible();
    const prompt = customer.getByRole('group', { name: 'Ваша проблема решена?' });
    await expect(prompt.getByText('На ответ даётся 2 минуты. Без ответа заявка закроется автоматически.')).toBeVisible();
    await expect(agent.getByRole('group', { name: 'Ваша проблема решена?' })).toHaveCount(0);
    await prompt.getByRole('button', { name: 'Нет, нужна помощь' }).click();
    await expect(prompt).toBeHidden();
    await expect(customer.locator('.chat-heading').getByText('В работе', { exact: true })).toBeVisible();

    await expect(agent.locator('.chat-heading').getByText('В работе', { exact: true })).toBeVisible();
    await answer.click();
    await expect(agent.locator('.chat-heading').getByText('Ответ дан', { exact: true })).toBeVisible();
    await expect(customer.locator('.chat-heading').getByText('Ответ дан', { exact: true })).toBeVisible();
    await prompt.getByRole('button', { name: 'Да, решена' }).click();
    await expect(prompt).toBeHidden();
    await expect(customer.locator('.chat-heading').getByText('Закрыта', { exact: true })).toBeVisible();
    await expect(customer.getByRole('textbox', { name: 'Сообщение' })).toBeDisabled();
    await expect(agent.locator('.chat-heading').getByText('Закрыта', { exact: true })).toBeVisible();
    await expect(agent.getByRole('textbox', { name: 'Сообщение' })).toBeDisabled();
  } finally {
    await agent.close();
  }
});

test('loads the next page of real tickets as mobile cards', async ({ page, baseURL }, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page, 'customer2@example.test');
  await expect(page).toHaveURL(/\/help$/);

  const prefix = `Pagination ${Date.now()}`;
  const responses = await Promise.all(Array.from({ length: 21 }, (_, index) => page.request.post('/api/tickets', {
    headers: { Origin: baseURL! },
    data: { subject: `${prefix} ${index}`, description: 'Проверка постраничной загрузки.' },
  })));
  expect(responses.map((response) => response.status())).toEqual(Array(21).fill(201));

  await page.getByRole('link', { name: 'Все заявки' }).click();
  await expect(page).toHaveURL(/\/tickets$/);
  const list = page.getByRole('region', { name: 'Список заявок' });
  const cards = list.getByRole('link', { name: new RegExp(prefix) });
  await expect(cards).toHaveCount(20);
  await expect(list.getByRole('table')).toBeHidden();
  await page.getByRole('button', { name: 'Показать ещё' }).click();
  await expect(cards).toHaveCount(21);
  await expect(page.getByRole('button', { name: 'Показать ещё' })).toBeHidden();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: testInfo.outputPath('tickets-mobile.png') });
});
