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
    await agent1.page.getByRole('combobox', { name: 'Тема' }).selectOption('dark');
    await agent1.page.screenshot({ path: testInfo.outputPath('queue-desktop-dark.png') });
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
    await winner.getByRole('group', { name: 'Представление диалога' }).getByRole('button', { name: 'Заявка' }).click();
    const details = winner.getByRole('region', { name: 'Детали заявки' });
    await expect(details).toBeVisible();
    await details.getByRole('button', { name: 'Закрыть заявку' }).click();
    await winner.getByRole('group', { name: 'Представление диалога' }).getByRole('button', { name: 'Диалог' }).click();
    await expect(operatorComposer).toHaveAttribute('readonly', '');
    await expect(operatorComposer).toHaveValue('Несохранённый ответ оператора');
    await expect(winner.getByText('Заявка закрыта.', { exact: true })).toBeVisible();
    releasePost?.();
    await expect(clientComposer).toHaveAttribute('readonly', '');
    await expect(clientComposer).toHaveValue('Черновик во время закрытия');
    await expect(customer1.page.getByText('Заявка изменилась. Текст сообщения сохранён.')).toBeVisible();
  } finally {
    releasePost?.();
    await Promise.all(contexts.map((context) => context.close()));
  }
});

test('loads the next page of real tickets as mobile cards', async ({ page, baseURL }, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page, 'customer2@example.test');
  await expect(page).toHaveURL(/\/tickets$/);

  const prefix = `Pagination ${Date.now()}`;
  const responses = await Promise.all(Array.from({ length: 21 }, (_, index) => page.request.post('/api/tickets', {
    headers: { Origin: baseURL! },
    data: { subject: `${prefix} ${index}`, description: 'Проверка постраничной загрузки.' },
  })));
  expect(responses.map((response) => response.status())).toEqual(Array(21).fill(201));

  await page.reload();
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
