import { defineConfig } from '@playwright/test';

const webOrigin = 'http://127.0.0.1:3100';
const apiOrigin = 'http://127.0.0.1:3101';
const release = process.env.PLAYWRIGHT_RELEASE === '1';
const releaseOrigin = release ? process.env.PLAYWRIGHT_RELEASE_ORIGIN : undefined;
const workerOrigin = 'http://127.0.0.1:3102';
const assistantToken = 'playwright-fixture-assistant-token-1042';

export default defineConfig({
  testDir: './tests/session',
  outputDir: './test-results/session',
  fullyParallel: false,
  workers: 1,
  use: {
    baseURL: releaseOrigin ?? webOrigin,
    channel: process.env.PLAYWRIGHT_CHANNEL,
    trace: 'retain-on-failure',
  },
  webServer: releaseOrigin ? undefined : [
    {
      command: 'node scripts/start-standalone.mjs',
      url: webOrigin,
      env: {
        WEB_API_ORIGIN: apiOrigin,
        HOSTNAME: '127.0.0.1',
        PORT: '3100',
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
        ...(release ? { ASSISTANT_API_TOKEN: assistantToken } : {}),
      },
      reuseExistingServer: false,
    },
    ...(release ? [{
      command: 'pnpm --filter @support-desk/worker run start:prod',
      url: `${workerOrigin}/health/ready`,
      env: {
        NODE_ENV: 'test',
        WORKER_PORT: '3102',
        AI_MODE: 'fixture',
        ASSISTANT_API_TOKEN: assistantToken,
        ASSISTANT_API_URL: apiOrigin,
        KAFKA_BROKERS: process.env.PLAYWRIGHT_KAFKA_BROKERS ?? '',
      },
      reuseExistingServer: false,
    }] : []),
  ],
});
