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
      command: 'node scripts/start-standalone.mjs',
      url: webOrigin,
      env: { WEB_API_ORIGIN: apiOrigin, HOSTNAME: '127.0.0.1', PORT: '3100' },
      reuseExistingServer: false,
    },
  ],
});
