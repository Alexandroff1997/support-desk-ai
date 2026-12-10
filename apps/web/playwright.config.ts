import { defineConfig } from '@playwright/test';

const webOrigin = 'http://127.0.0.1:3100';
const apiOrigin = 'http://127.0.0.1:3101';

export default defineConfig({
  testDir: './tests/e2e',
  outputDir: './test-results/e2e',
  fullyParallel: true,
  workers: 2,
  use: {
    baseURL: webOrigin,
    channel: process.env.PLAYWRIGHT_CHANNEL,
    trace: 'retain-on-failure',
  },
  webServer: [
    {
      command: 'node --experimental-strip-types --disable-warning=MODULE_TYPELESS_PACKAGE_JSON tests/fake-api.mjs',
      url: `${apiOrigin}/health`,
      env: { PORT: '3101' },
      reuseExistingServer: false,
    },
    {
      command: 'pnpm run start --hostname 127.0.0.1 --port 3100',
      url: webOrigin,
      env: { WEB_API_ORIGIN: apiOrigin },
      reuseExistingServer: false,
    },
  ],
});
