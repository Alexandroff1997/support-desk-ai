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
