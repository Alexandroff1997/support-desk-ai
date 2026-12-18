import { setTheme } from '../helpers/set-theme';
import { expect, test, type APIRequestContext, type Page } from '@playwright/test';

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
  await expect(page).toHaveURL(/\/help$/);
  await expect(page.getByRole('heading', { name: /Чем помочь/ })).toBeVisible();
}

test('rejects invalid credentials on the dark mobile login screen', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/login');
  await setTheme(page, 'dark');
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
  await setTheme(page, 'light');
  await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(255, 255, 255)');
  await page.getByRole('button', { name: 'Профиль и настройки' }).click();
  await expect(page.getByRole('dialog', { name: 'Профиль и настройки' })).toHaveCSS('background-color', 'rgb(255, 255, 255)');
  await page.keyboard.press('Escape');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.screenshot({ path: testInfo.outputPath('help-light-mobile.png') });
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
  expect(loginHtml.headers().location).toMatch(/\/help$/);

  await page.goto('/desk');
  await expect(page).toHaveURL(/\/help$/);
  await expect(page.getByRole('heading', { name: /Чем помочь/ })).toBeVisible();
  await page.getByRole('link', { name: 'Мои заявки', exact: true }).click();
  await expect(page).toHaveURL(/\/tickets$/);
  await expect(page.getByRole('heading', { name: 'Мои заявки' })).toBeVisible();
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
  await page.getByRole('button', { name: 'Профиль и настройки' }).click();
  await page.getByRole('dialog', { name: 'Профиль и настройки' }).getByRole('button', { name: 'Выйти' }).click();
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
  await setTheme(page, 'dark');
  await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(17, 16, 21)');
  await page.getByRole('button', { name: 'Профиль и настройки' }).click();
  await expect(page.getByRole('dialog', { name: 'Профиль и настройки' })).toHaveCSS('background-color', 'rgb(27, 26, 32)');
  await page.keyboard.press('Escape');
  await page.screenshot({ path: testInfo.outputPath('desk-dark-desktop.png') });
});

async function revokeSession(page: Page, request: APIRequestContext) {
  const sessionCookie = (await page.context().cookies(page.url())).find(({ name }) => name === 'sid');
  expect(sessionCookie?.value).toBeTruthy();

  // An isolated request revokes the session without clearing the browser cookie.
  const logout = await request.post(`${apiOrigin}/api/auth/logout`, {
    headers: {
      Cookie: `sid=${sessionCookie!.value}`,
      Origin: new URL(page.url()).origin,
    },
  });
  expect(logout.status()).toBe(204);
}

test('revoked server session is detected on focus and sends the user to login', async ({ page, request }) => {
  // The customer list has no chat socket that could detect revocation before focus.
  const tickets = page.waitForResponse((response) => new URL(response.url()).pathname === '/api/tickets/mine');
  await loginAsCustomer(page);
  expect((await tickets).status()).toBe(200);
  await revokeSession(page, request);

  const me = page.waitForResponse('**/api/me');
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  expect((await me).status()).toBe(401);
  await expect(page).toHaveURL('/login?reason=expired&returnTo=%2Fhelp');
  await expect(page.getByText('Сессия завершилась. Войдите снова.')).toBeVisible();
});

test('open chat detects revocation and resumes the same ticket after login', async ({ page, request }) => {
  await loginAsCustomer(page);
  const ticket = await createSessionTicket(page, 'revoked session');
  const returnTo = `${ticket.href}?probe=expired`;
  const history = page.waitForResponse((response) => new URL(response.url()).pathname === `/api${ticket.href}/messages`);
  await page.goto(returnTo);
  expect((await history).status()).toBe(200);
  await revokeSession(page, request);

  await expect(page).toHaveURL(`/login?reason=expired&returnTo=${encodeURIComponent(returnTo)}`);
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

    await firstPage.getByRole('button', { name: 'Профиль и настройки' }).click();
    await firstPage.getByRole('dialog', { name: 'Профиль и настройки' }).getByRole('button', { name: 'Выйти' }).click();
    await expect(firstPage).toHaveURL(/\/login$/);

    const firstMe = await firstPage.request.get(`${apiOrigin}/api/me`);
    expect(firstMe.status()).toBe(401);
    const secondMe = await secondPage.request.get(`${apiOrigin}/api/me`);
    expect(secondMe.status()).toBe(200);
    await expect(secondPage).toHaveURL(/\/help$/);
  } finally {
    await firstContext.close();
    await secondContext.close();
  }
});

