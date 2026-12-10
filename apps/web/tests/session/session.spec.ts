import { expect, test, type Page } from '@playwright/test';

const apiOrigin = 'http://127.0.0.1:3101';
const demoPassword = 'SupportDeskDemo123!';

async function signIn(page: Page, email: string) {
  await page.goto('/login');
  await page.getByLabel('Электронная почта').fill(email);
  await page.getByLabel('Пароль').fill(demoPassword);
  await page.getByRole('button', { name: 'Войти' }).click();
}

async function loginAsCustomer(page: Page, account = 'customer1@example.test') {
  await signIn(page, account);
  await expect(page).toHaveURL(/\/tickets$/);
  await expect(page.getByRole('heading', { name: 'Мои заявки' })).toBeVisible();
}

test('rejects invalid credentials on the dark mobile login screen', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/login');
  await page.getByRole('combobox', { name: 'Тема' }).selectOption('dark');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.getByLabel('Электронная почта').fill('customer1@example.test');
  await page.getByLabel('Пароль').fill('Wrong password');
  await page.getByRole('button', { name: 'Войти' }).click();

  await expect(page.getByText('Неверная почта или пароль.')).toBeVisible();
  await expect(page).toHaveURL(/\/login$/);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.screenshot({ path: testInfo.outputPath('login-dark-mobile.png') });
});

test('customer login uses a real HttpOnly API session and guards SSR routes', async ({ page, context, baseURL }, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await loginAsCustomer(page);
  await page.getByRole('combobox', { name: 'Тема' }).selectOption('light');
  await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(250, 252, 254)');
  await expect(page.getByRole('region', { name: 'Аккаунт' })).toHaveCSS('background-color', 'rgb(252, 253, 255)');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.screenshot({ path: testInfo.outputPath('tickets-light-mobile.png') });
  const webCookie = (await context.cookies(baseURL)).find(({ name }) => name === 'sid');
  expect(webCookie?.httpOnly).toBe(true);

  const me = await page.request.get(`${apiOrigin}/api/me`);
  expect(me.status()).toBe(200);
  expect((await me.json()).user).toMatchObject({
    email: 'customer1@example.test',
    role: 'customer',
  });

  const loginHtml = await page.request.get('/login', { maxRedirects: 0 });
  expect(loginHtml.status()).toBe(307);
  expect(loginHtml.headers().location).toMatch(/\/tickets$/);
});

async function createSessionTicket(page: Page, scenario: string) {
  const subject = `Session test: ${scenario}`;
  const response = await page.request.post('/api/tickets', {
    headers: { Origin: new URL(page.url()).origin },
    data: { subject, description: 'Ticket created for the session test.' },
  });
  expect(response.status()).toBe(201);
  const { id } = await response.json();
  return { href: `/tickets/${id}`, subject };
}

test('guest login resumes the local ticket URL including its query', async ({ page }) => {
  const account = 'customer2@example.test';
  await loginAsCustomer(page, account);
  const ticket = await createSessionTicket(page, 'direct link');
  await page.getByRole('button', { name: 'Выйти' }).click();
  await expect(page).toHaveURL(/\/login$/);

  const returnTo = `${ticket.href}?probe=resume`;
  await page.goto(returnTo);
  const currentUrl = new URL(page.url());
  expect(currentUrl.pathname).toBe('/login');
  expect(currentUrl.searchParams.get('returnTo')).toBe(returnTo);
  await page.getByLabel('Электронная почта').fill(account);
  await page.getByLabel('Пароль').fill(demoPassword);
  await page.getByRole('button', { name: 'Войти' }).click();
  await expect(page).toHaveURL((url) => url.pathname + url.search === returnTo);
  await expect(page.getByRole('heading', { name: ticket.subject })).toBeVisible();
});

test('operator login opens the queue', async ({ page }, testInfo) => {
  await signIn(page, 'agent1@example.test');
  await expect(page).toHaveURL(/\/desk$/);
  await expect(page.getByRole('heading', { name: 'Очередь', exact: true })).toBeVisible();
  await page.getByRole('combobox', { name: 'Тема' }).selectOption('dark');
  await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(20, 20, 20)');
  await expect(page.getByRole('region', { name: 'Аккаунт' })).toHaveCSS('background-color', 'rgb(30, 32, 34)');
  await page.screenshot({ path: testInfo.outputPath('desk-dark-desktop.png') });
});

test('customer is redirected from the operator desk to their tickets', async ({ page }) => {
  await loginAsCustomer(page);
  await page.goto('/desk');
  await expect(page).toHaveURL(/\/tickets$/);
  await expect(page.getByRole('heading', { name: 'Мои заявки' })).toBeVisible();
});

test('revoked server session is detected on focus and sends the user to login', async ({ page, context, playwright, baseURL }) => {
  await loginAsCustomer(page);
  const ticket = await createSessionTicket(page, 'revoked session');
  const returnTo = `${ticket.href}?probe=expired`;
  await page.goto(returnTo);
  const sessionCookie = (await context.cookies(baseURL)).find(({ name }) => name === 'sid');
  expect(sessionCookie?.value).toBeTruthy();

  const revoker = await playwright.request.newContext({ baseURL: apiOrigin });
  try {
    const logout = await revoker.post('/api/auth/logout', {
      headers: {
        Cookie: `sid=${sessionCookie!.value}`,
        Origin: 'http://127.0.0.1:3100',
      },
    });
    expect(logout.status()).toBe(204);
  } finally {
    await revoker.dispose();
  }

  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect(page).toHaveURL(/\/login\?reason=expired&returnTo=%2Ftickets%2F[0-9a-f-]{36}%3Fprobe%3Dexpired$/i);
  await expect(page.getByText('Сессия завершилась. Войдите снова.')).toBeVisible();
  await page.getByLabel('Электронная почта').fill('customer1@example.test');
  await page.getByLabel('Пароль').fill(demoPassword);
  await page.getByRole('button', { name: 'Войти' }).click();
  await expect(page).toHaveURL((url) => url.pathname + url.search === returnTo);
  await expect(page.getByRole('heading', { name: ticket.subject })).toBeVisible();
});

test('logout revokes only its browser session', async ({ browser, baseURL }) => {
  const firstContext = await browser.newContext({ baseURL });
  const secondContext = await browser.newContext({ baseURL });
  const firstPage = await firstContext.newPage();
  const secondPage = await secondContext.newPage();

  try {
    const anonymousPage = await secondPage.request.get('/desk', { maxRedirects: 0 });
    expect(anonymousPage.status()).toBe(307);
    const loginLocation = new URL(anonymousPage.headers().location!, baseURL);
    expect(loginLocation.pathname).toBe('/login');
    expect(loginLocation.searchParams.get('returnTo')).toBe('/desk');
    const anonymousMe = await secondPage.request.get(`${apiOrigin}/api/me`);
    expect(anonymousMe.status()).toBe(401);

    await loginAsCustomer(firstPage);
    await loginAsCustomer(secondPage);

    const crossOriginLogout = await firstPage.request.post('/api/auth/logout', {
      headers: { Origin: 'https://other.example.test' },
    });
    expect(crossOriginLogout.status()).toBe(403);
    expect((await firstPage.request.get('/api/me')).status()).toBe(200);

    await firstPage.getByRole('button', { name: 'Выйти' }).click();
    await expect(firstPage).toHaveURL(/\/login$/);

    const firstMe = await firstPage.request.get(`${apiOrigin}/api/me`);
    expect(firstMe.status()).toBe(401);
    const secondMe = await secondPage.request.get(`${apiOrigin}/api/me`);
    expect(secondMe.status()).toBe(200);
    await expect(secondPage).toHaveURL(/\/tickets$/);
  } finally {
    await firstContext.close();
    await secondContext.close();
  }
});

