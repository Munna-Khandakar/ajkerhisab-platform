import { defineConfig, devices } from '@playwright/test';
import { randomBytes } from 'node:crypto';

// Ephemeral credentials for the local test database only; inherited by Playwright workers.
process.env.E2E_REVIEWER_PASSWORD ??= randomBytes(24).toString('base64url');

/**
 * End-to-end tests run the production builds of the web app and the API against the test
 * database and Mailpit (pnpm dev:infra locally; service containers in CI). Dedicated ports
 * keep them apart from `pnpm dev`.
 */
const webPort = Number(process.env.E2E_WEB_PORT ?? 3101);
const apiPort = Number(process.env.E2E_API_PORT ?? 4101);
const webOrigin = `http://localhost:${webPort}`;

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : 'list',
  use: { baseURL: webOrigin, trace: 'retain-on-failure' },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'mobile', use: { ...devices['Pixel 7'] } },
  ],
  webServer: [
    {
      command: 'node dist/cli/provision-reviewer.js --rotate-password && node dist/main.js',
      cwd: '../api',
      url: `http://127.0.0.1:${apiPort}/health/ready`,
      reuseExistingServer: false,
      timeout: 60_000,
      env: {
        NODE_ENV: 'test',
        HOST: '127.0.0.1',
        PORT: String(apiPort),
        LOG_LEVEL: 'warn',
        DATABASE_URL:
          process.env.TEST_DATABASE_URL ??
          'postgres://ajkerhisab:ajkerhisab@127.0.0.1:5432/ajkerhisab_test',
        WEB_ORIGIN: webOrigin,
        CORS_ORIGINS: '',
        BETTER_AUTH_SECRET:
          process.env.BETTER_AUTH_SECRET ?? 'e2e-only-secret-not-for-real-use-0123456789',
        SMTP_URL: process.env.SMTP_URL ?? 'smtp://127.0.0.1:1025',
        MAIL_FROM: 'AjkerHisab <no-reply@ajkerhisab.test>',
        GOOGLE_CLIENT_ID: '',
        GOOGLE_CLIENT_SECRET: '',
        OPENAPI_ENABLED: 'false',
        REVIEWER_LOGIN_ENABLED: 'true',
        REVIEWER_PROVISION_ALLOWED: 'true',
        REVIEWER_PASSWORD: process.env.E2E_REVIEWER_PASSWORD,
      },
    },
    {
      command: 'pnpm start',
      url: `${webOrigin}/healthz`,
      reuseExistingServer: false,
      timeout: 60_000,
      env: { WEB_PORT: String(webPort), API_INTERNAL_URL: `http://127.0.0.1:${apiPort}` },
    },
  ],
});
