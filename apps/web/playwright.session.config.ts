import { defineConfig } from '@playwright/test';

const webOrigin = 'http://127.0.0.1:3100';
const apiOrigin = 'http://127.0.0.1:3101';

export default defineConfig({
  testDir: './tests/session',
  outputDir: './test-results/session',
  fullyParallel: false,
  workers: 1,
  use: {
    baseURL: webOrigin,
    channel: process.env.PLAYWRIGHT_CHANNEL,
    trace: 'retain-on-failure',
  },
  webServer: [
    {
      command: 'pnpm run start --hostname 127.0.0.1 --port 3100',
      url: webOrigin,
      env: {
        WEB_API_ORIGIN: apiOrigin,
      },
      reuseExistingServer: false,
    },
    {
      command: 'pnpm --filter @support-desk/api run start:prod',
      url: `${apiOrigin}/api/docs-json`,
      env: {
        NODE_ENV: 'test',
        API_PORT: '3101',
        API_ALLOWED_ORIGINS: webOrigin,
        API_COOKIE_SECURE: 'false',
        KAFKA_BROKERS: process.env.PLAYWRIGHT_KAFKA_BROKERS ?? '',
      },
      reuseExistingServer: false,
    },
  ],
});
