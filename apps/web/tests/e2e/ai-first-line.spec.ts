import { expect } from '@playwright/test';
import { test } from './fixtures';
import { botDemoTicket, demoTickets } from '../fixtures/ticket-data';

const ticketId = botDemoTicket.id;

test('customer can hand an active bot conversation to an operator', async ({ page }) => {
  await page.goto('/login');
  await page.getByLabel('Электронная почта').fill('customer1@example.test');
  await page.getByLabel('Пароль').fill('SupportDeskDemo123!');
  await page.getByRole('button', { name: 'Войти' }).click();
  await expect(page).toHaveURL(/\/tickets$/);
  await page.goto(`/tickets/${ticketId}`);

  await expect(page.getByText('Виртуальный помощник', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Да, вопрос решён' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Нет, не помогло' })).toBeVisible();

  const handoffTicket = { ...botDemoTicket, botState: 'waiting_agent', botConfirmationMessageId: undefined };
  let actionBody: unknown;
  let handedOff = false;
  await page.route(`**/api/tickets/${ticketId}`, (route) => handedOff
    ? route.fulfill({ json: handoffTicket })
    : route.continue());
  await page.route(`**/api/tickets/${ticketId}/bot-action`, async (route) => {
    actionBody = route.request().postDataJSON();
    handedOff = true;
    await route.fulfill({ json: handoffTicket });
  });

  await page.getByRole('button', { name: 'Позвать оператора' }).last().click();
  await expect.poll(() => actionBody).toEqual({ action: 'handoff' });
  await expect(page.getByText('Передали обращение оператору.', { exact: false })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Да, вопрос решён' })).toBeDisabled();
});

test('quick handoff under a solution identifies the source message', async ({ page }) => {
  await page.goto('/login');
  await page.getByLabel('Электронная почта').fill('customer1@example.test');
  await page.getByLabel('Пароль').fill('SupportDeskDemo123!');
  await page.getByRole('button', { name: 'Войти' }).click();
  await expect(page).toHaveURL(/\/tickets$/);
  await page.goto(`/tickets/${ticketId}`);

  let actionBody: unknown;
  await page.route(`**/api/tickets/${ticketId}/bot-action`, async (route) => {
    actionBody = route.request().postDataJSON();
    await route.fulfill({ json: { ...botDemoTicket, botState: 'waiting_agent', botConfirmationMessageId: undefined } });
  });
  await page.getByRole('button', { name: 'Позвать оператора' }).first().click();
  await expect.poll(() => actionBody).toEqual({ action: 'handoff', messageId: botDemoTicket.botConfirmationMessageId });
});

test('operator draft is hidden after the latest non-system message is sent by the agent', async ({ page }) => {
  const ticketId = demoTickets[0].id;
  await page.goto('/login');
  await page.getByLabel('Электронная почта').fill('agent1@example.test');
  await page.getByLabel('Пароль').fill('SupportDeskDemo123!');
  await page.getByRole('button', { name: 'Войти' }).click();
  await expect(page).toHaveURL(/\/desk$/);
  await page.goto(`/tickets/${ticketId}`);

  await expect(page.getByText('Ожидаем доставку 10 декабря.')).toBeVisible();
  await page.getByRole('textbox', { name: 'Сообщение' }).fill('Проверил информацию и ответил клиенту.');
  await page.getByRole('button', { name: 'Отправить сообщение' }).click();
  await expect(page.getByText('Проверил информацию и ответил клиенту.')).toBeVisible();
  await expect(page.getByText('Ожидаем доставку 10 декабря.')).toBeHidden();
});
