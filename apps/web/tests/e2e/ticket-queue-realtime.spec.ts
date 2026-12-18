import { ticketSummarySchema } from '@support-desk/contracts';
import { expect, test } from '@playwright/test';
import { botDemoTicket } from '../fixtures/ticket-data';

test('agent queue refreshes when the server announces a queue change', async ({ page }) => {
  let socket: import('@playwright/test').WebSocketRoute | undefined;
  let connected = false;
  let handedOff = false;
  const queueTicket = ticketSummarySchema.strip().parse({ ...botDemoTicket, botState: 'waiting_agent' });
  await page.route((url) => url.pathname === '/api/tickets/queue', (route) =>
    route.fulfill({ json: { items: handedOff ? [queueTicket] : [], nextCursor: null } }),
  );
  await page.routeWebSocket((url) => url.pathname === '/socket.io' || url.pathname === '/socket.io/', (route) => {
    socket = route;
    route.onMessage((packet) => {
      if (packet === '40') {
        connected = true;
        route.send('40{"sid":"agent-session"}');
      } else if (packet === '2') route.send('3');
    });
    route.send('0{"sid":"engine","upgrades":[],"pingInterval":25000,"pingTimeout":20000,"maxPayload":1000000}');
  });
  await page.goto('/login');
  await page.getByLabel('Электронная почта').fill('agent1@example.test');
  await page.getByLabel('Пароль').fill('SupportDeskDemo123!');
  await page.getByRole('button', { name: 'Войти' }).click();
  await expect(page).toHaveURL(/\/desk$/);
  await expect(page.getByRole('region', { name: 'Очередь заявок' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Очередь пуста' })).toBeVisible();
  await expect.poll(() => connected).toBe(true);

  handedOff = true;
  socket!.send('42["ticket.queue_changed"]');
  await expect(page.getByRole('link', { name: queueTicket.subject })).toBeVisible();
});

test('agent viewing a bot ticket cannot use customer confirmation actions', async ({ page }) => {
  await page.goto('/login');
  await page.getByLabel('Электронная почта').fill('agent1@example.test');
  await page.getByLabel('Пароль').fill('SupportDeskDemo123!');
  await page.getByRole('button', { name: 'Войти' }).click();
  await expect(page).toHaveURL(/\/desk$/);
  await page.goto(`/tickets/${botDemoTicket.id}`);

  await expect(page.getByRole('button', { name: 'Да, вопрос решён' })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Нет, не помогло' })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Позвать оператора' })).toBeDisabled();
});

test('desktop queue previews the first matching ticket and keeps the mobile list usable', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/login');
  await page.getByLabel('Электронная почта').fill('agent1@example.test');
  await page.getByLabel('Пароль').fill('SupportDeskDemo123!');
  await page.getByRole('button', { name: 'Войти' }).click();
  const list = page.getByRole('table', { name: 'Заявки' });
  const first = list.getByRole('link').first();
  const preview = page.getByRole('region', { name: 'Просмотр заявки' });
  await expect(first).toBeVisible();
  await expect(preview.getByRole('heading', { name: await first.innerText() })).toBeVisible();
  await expect(preview.getByRole('button', { name: 'Взять в работу' })).toBeVisible();
  expect((await list.boundingBox())!.width).toBeLessThan((await preview.boundingBox())!.width);
  const search = page.getByRole('searchbox');
  await search.fill('нет совпадений');
  await expect(preview).toBeHidden();
  await expect(page.getByText('Ничего не найдено')).toBeVisible();
  await search.clear();
  await expect(preview).toBeVisible();
  await page.setViewportSize({ width: 320, height: 568 });
  await expect(preview).toBeHidden();
  await expect(page.getByRole('button', { name: 'Взять в работу' }).first()).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});
