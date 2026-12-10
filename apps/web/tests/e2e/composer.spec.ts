import { expect, type Page } from '@playwright/test';
import { demoTickets } from '../fixtures/ticket-data';
import { setTheme } from '../helpers/set-theme';
import { test } from './fixtures';

const ticket = demoTickets[0];
const ticketPath = `/tickets/${ticket.id}`;
const closedTicket = { ...ticket, status: 'closed' };

async function openConversation(page: Page) {
  await page.goto('/login');
  await page.getByLabel('Электронная почта').fill('agent1@example.test');
  await page.getByLabel('Пароль').fill('SupportDeskDemo123!');
  await page.getByRole('button', { name: 'Войти' }).click();
  await expect(page).toHaveURL(/\/desk$/);
  await page.goto(ticketPath);
}

async function closeConversation(page: Page, width: number) {
  if (width < 832) {
    await page.getByRole('button', { name: 'Открыть меню' }).click();
    await page.getByRole('dialog', { name: 'Меню' }).getByRole('button', { name: 'Заявка', exact: true }).click();
  } else {
    await page.getByRole('group', { name: 'Представление диалога' }).getByRole('button', { name: 'Заявка' }).click();
  }
  await page.getByRole('button', { name: 'Закрыть заявку', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Детали заявки' }).getByText('Закрыта', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Вернуться в диалог' }).click();
}

for (const [theme, width] of [['light', 1280], ['dark', 390]] as const) {
  for (const keepDraft of [false, true]) {
    test(`${theme} composer has no focus frame and becomes disabled on closure (draft: ${keepDraft})`, async ({ page }, testInfo) => {
      await page.setViewportSize({ width, height: 844 });
      let closed = false;
      let sends = 0;
      page.on('request', (request) => {
        if (request.method() === 'POST' && new URL(request.url()).pathname === `/api${ticketPath}/messages`) sends++;
      });
      await page.route(`**/api${ticketPath}/close`, async (route) => {
        closed = true;
        await route.fulfill({ json: closedTicket });
      });
      await page.route(`**/api${ticketPath}`, (route) => closed
        ? route.fulfill({ json: closedTicket }) : route.continue());
      await openConversation(page);
      await setTheme(page, theme);
      const field = page.getByRole('textbox', { name: 'Сообщение' });
      const send = page.getByRole('button', { name: 'Отправить сообщение' });
      await expect(field).toBeEnabled();
      await field.focus();
      await expect(field).toBeFocused();
      await expect(field).toHaveCSS('outline-style', 'none');
      await field.fill('Ответ до закрытия');
      await send.click();
      await expect(page.getByRole('article').last()).toContainText('Ответ до закрытия');
      await expect(field).toHaveValue('');
      if (keepDraft) await field.fill('Сохранённый черновик');

      await closeConversation(page, width);
      await expect(field).toBeDisabled();
      await expect(send).toBeDisabled();
      await expect(field).toHaveValue(keepDraft ? 'Сохранённый черновик' : '');
      await expect(field).toHaveAccessibleDescription(/Заявка закрыта\./);
      await expect(page.getByRole('button', { name: 'Вставить в ответ' })).toHaveCount(0);
      await field.evaluate((element: HTMLTextAreaElement) => element.focus());
      await expect(field).not.toBeFocused();
      await send.click({ force: true });
      expect(sends).toBe(1);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      await page.screenshot({ path: testInfo.outputPath(`closed-${theme}-${keepDraft ? 'draft' : 'empty'}.png`) });
    });
  }
}

test('closure while sending preserves the rejected reply and disables further input', async ({ page }) => {
  let closed = false;
  await page.route(`**/api${ticketPath}`, (route) => closed
    ? route.fulfill({ json: closedTicket }) : route.continue());
  await page.route(`**/api${ticketPath}/messages`, async (route) => {
    if (route.request().method() !== 'POST') return route.continue();
    closed = true;
    await route.fulfill({ status: 409, json: { code: 'TICKET_CLOSED', message: 'Ticket is closed' } });
  });
  await openConversation(page);
  const field = page.getByRole('textbox', { name: 'Сообщение' });
  await field.fill('Ответ во время закрытия');
  await page.getByRole('button', { name: 'Отправить сообщение' }).click();
  await expect(field).toBeDisabled();
  await expect(field).toHaveValue('Ответ во время закрытия');
  await expect(page.getByRole('status').filter({ hasText: 'Заявка изменилась.' })).toContainText('Текст сообщения сохранён.');
  await expect(page.getByRole('button', { name: 'Отправить сообщение' })).toBeDisabled();
});
