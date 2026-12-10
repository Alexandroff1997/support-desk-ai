import AxeBuilder from '@axe-core/playwright';
import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { setTheme } from '../helpers/set-theme';

const demoPassword = 'SupportDeskDemo123!';
const question = 'Как оформить возврат заказа №1042?';
const sourceTitle = 'Возврат товара';

async function signIn(page: Page, email: string) {
  await page.goto('/login');
  await page.getByLabel('Электронная почта').fill(email);
  await page.getByLabel('Пароль').fill(demoPassword);
  await page.getByRole('button', { name: 'Войти' }).click();
}

async function expectNoHydrationErrors(errors: string[]) {
  expect(errors, `Hydration errors in browser console:\n${errors.join('\n')}`).toEqual([]);
}

async function expectA11yClean(page: Page) {
  const results = await new AxeBuilder({ page }).analyze();
  expect(results.violations.map(({ id, impact, description }) => ({ id, impact, description }))).toEqual([]);
}

test('FE07/08: customer and operator complete an AI-assisted return reply', async ({ browser, baseURL }, testInfo) => {
  const contexts: BrowserContext[] = [];
  const hydrationErrors: string[] = [];
  const recordVideo = process.env.RELEASE_RECORD_DEMO === '1'
    ? { dir: testInfo.outputPath('demo') }
    : undefined;
  const customerContext = await browser.newContext({
    baseURL,
    viewport: { width: 1280, height: 900 },
    recordVideo,
  });
  const agentContext = await browser.newContext({
    baseURL,
    viewport: { width: 1280, height: 900 },
    recordVideo,
  });
  contexts.push(customerContext, agentContext);
  const customer = await customerContext.newPage();
  const agent = await agentContext.newPage();

  for (const page of [customer, agent]) {
    page.on('console', (message) => {
      if (message.type() === 'error' && /hydration|hydrating|did not match|server html/i.test(message.text())) {
        hydrationErrors.push(`${new URL(page.url()).pathname}: ${message.text()}`);
      }
    });
    page.on('pageerror', (error) => {
      hydrationErrors.push(`${new URL(page.url()).pathname}: ${error.message}`);
    });
  }

  try {
    await Promise.all([
      signIn(customer, 'customer1@example.test'),
      signIn(agent, 'agent1@example.test'),
    ]);
    await expect(customer).toHaveURL(/\/tickets$/);
    await expect(agent).toHaveURL(/\/desk$/);

    const subject = 'Возврат заказа №1042';
    const create = await customer.request.post('/api/tickets', {
      headers: { Origin: new URL(customer.url()).origin },
      data: {
        subject,
        description: 'Нужна помощь с оформлением возврата заказа №1042.',
        orderNumber: 1042,
        categoryId: 'a1000000-0000-4000-8000-000000000001',
      },
    });
    expect(create.status()).toBe(201);
    const ticket = await create.json() as { id: string };
    const ticketPath = `/tickets/${ticket.id}`;

    await agent.reload();
    const ticketRow = agent.getByRole('row').filter({ has: agent.locator(`a[href="${ticketPath}"]`) });
    await expect(ticketRow).toBeVisible();
    await ticketRow.getByRole('button', { name: 'Взять в работу' }).click();
    await expect(agent).toHaveURL(new RegExp(`${ticketPath}$`));
    await expect(agent.getByRole('heading', { name: subject })).toBeVisible();
    await agent.setViewportSize({ width: 390, height: 844 });

    await customer.goto(ticketPath);
    await expect(customer.getByRole('heading', { name: subject })).toBeVisible();
    const customerComposer = customer.getByRole('textbox', { name: 'Сообщение' });
    await customerComposer.fill(question);
    await customer.getByRole('button', { name: 'Отправить сообщение' }).click();
    await expect(customer.getByText(question, { exact: true })).toBeVisible();

    const forbiddenDraft = await customer.request.get(`/api/tickets/${ticket.id}/draft`);
    expect(forbiddenDraft.status()).toBe(403);

    const operatorComposer = agent.getByRole('textbox', { name: 'Сообщение' });
    await expect(agent.getByText(question, { exact: true })).toBeVisible();
    await expect(agent.getByRole('button', { name: 'ИИ-черновик' })).toBeVisible();
    await expect(customer.getByText('ИИ-черновик', { exact: true })).toHaveCount(0);
    await expect(customer.getByText(sourceTitle, { exact: true })).toHaveCount(0);

    await setTheme(agent, 'dark');
    await expect(agent.locator('html')).toHaveAttribute('data-theme', 'dark');
    await expectA11yClean(agent);

    const mobileDraftButton = agent.getByRole('button', { name: 'ИИ-черновик' });
    await mobileDraftButton.focus();
    await agent.keyboard.press('Enter');
    const mobileDraftDialog = agent.getByRole('dialog', { name: 'ИИ-черновик' });
    await expect(mobileDraftDialog).toBeVisible();
    await expect(mobileDraftDialog.getByText(sourceTitle, { exact: true })).toBeVisible();
    await expect(mobileDraftDialog.locator('details').getByText(/Неиспользованный товар можно вернуть/)).toBeVisible();
    await expect(mobileDraftDialog.getByText('Категория заявки: Orders')).toBeVisible();
    const boxes = await mobileDraftDialog.locator('header, .ai-draft__text, details, .ai-draft__actions')
      .evaluateAll((elements) => elements.map((element) => {
        const { top, bottom } = element.getBoundingClientRect();
        return { top, bottom };
      }));
    expect(boxes).toHaveLength(4);
    expect(boxes.every(({ top }, index) => index === 0 || top >= boxes[index - 1].bottom)).toBe(true);
    await agent.screenshot({ path: testInfo.outputPath('mobile-dark.png'), fullPage: true });
    await expectA11yClean(agent);
    await agent.keyboard.press('Escape');
    await expect(mobileDraftDialog).toBeHidden();

    await mobileDraftButton.click();
    await mobileDraftDialog.getByRole('button', { name: 'Вставить в ответ' }).click();
    await expect(mobileDraftDialog).toBeHidden();
    await expect(operatorComposer).toBeFocused();
    const generatedDraft = await operatorComposer.inputValue();
    expect(generatedDraft).toContain('14 дней');

    await mobileDraftButton.click();
    await mobileDraftDialog.getByRole('button', { name: 'Вставить в ответ' }).click();
    const replaceDialog = agent.getByRole('dialog');
    await expect(replaceDialog).toBeVisible();
    await replaceDialog.getByRole('button', { name: 'Отмена' }).click();
    await expect(replaceDialog).toBeHidden();
    await expect(operatorComposer).toHaveValue(generatedDraft);

    await mobileDraftButton.click();
    await mobileDraftDialog.getByRole('button', { name: 'Вставить в ответ' }).click();
    await agent.getByRole('dialog').getByRole('button', { name: 'Заменить ответ' }).click();
    await expect(mobileDraftDialog).toBeHidden();
    await expect(operatorComposer).toBeFocused();
    await expect(operatorComposer).toHaveValue(generatedDraft);

    const finalReply = `${generatedDraft}\n\nЕсли товар не использовался, его можно вернуть в течение 14 дней с момента получения.`;
    await operatorComposer.fill(finalReply);
    await agent.setViewportSize({ width: 1280, height: 900 });
    await setTheme(agent, 'light');
    const desktopDraft = agent.getByRole('region', { name: 'ИИ-черновик' });
    await expect(desktopDraft).toBeVisible();
    await expect(agent.getByRole('dialog', { name: 'ИИ-черновик' })).toBeHidden();
    await expect(operatorComposer).toHaveValue(finalReply);
    await desktopDraft.getByText('Источники', { exact: true }).click();
    await expect(desktopDraft.getByText(sourceTitle, { exact: true })).toBeVisible();
    await agent.screenshot({ path: testInfo.outputPath('desktop-light.png'), fullPage: true });
    await expectA11yClean(agent);

    await agent.setViewportSize({ width: 1920, height: 1080 });
    await setTheme(agent, 'dark');
    await agent.screenshot({ path: testInfo.outputPath('desktop-dark.png'), fullPage: true });
    expect(await agent.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(1920);

    await agent.getByRole('button', { name: 'Отправить сообщение' }).click();
    await expect(agent.getByText(finalReply, { exact: true })).toBeVisible();
    await expect(customer.getByText(finalReply, { exact: true })).toBeVisible();

    await customer.reload();
    await expect(customer.getByRole('list', { name: 'История сообщений' }).getByText(finalReply, { exact: true })).toHaveCount(1);
    await expect(customer.getByText(question, { exact: true })).toHaveCount(1);

    await agent.getByRole('group', { name: 'Представление диалога' }).getByRole('button', { name: 'Заявка' }).click();
    const details = agent.getByRole('region', { name: 'Детали заявки' });
    await details.getByRole('button', { name: 'Закрыть заявку' }).click();
    await expect(details.getByText('Закрыта', { exact: true })).toBeVisible();
    await details.getByRole('button', { name: 'Вернуться в диалог' }).click();
    await expect(operatorComposer).toBeDisabled();
    await customer.reload();
    await expect(customer.locator('.chat-heading').getByText('Закрыта', { exact: true })).toBeVisible();
    await expectNoHydrationErrors(hydrationErrors);
  } finally {
    await Promise.all(contexts.map((context) => context.close()));
    await agent.video()?.saveAs(testInfo.outputPath('operator-demo.webm'));
  }
});
