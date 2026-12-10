import { test as playwright } from '@playwright/test';

export const test = playwright.extend({
  page: async ({ page }, runTest) => {
    await page.routeWebSocket(
      (url) => url.pathname === '/socket.io' || url.pathname === '/socket.io/',
      (socket) => { socket.close(); },
    );
    await runTest(page);
  },
});
