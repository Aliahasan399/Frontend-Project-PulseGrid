import { defineConfig, devices } from '@playwright/test';

const isCi = Boolean(process.env.CI);
// Locally we drive the installed Chrome channel; in CI we use Playwright's bundled browsers.
const chromiumChannel = process.env.PLAYWRIGHT_CHANNEL ?? (isCi ? undefined : 'chrome');

export default defineConfig({
  testDir: './tests/e2e',
  timeout: 90_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1,
  retries: isCi ? 1 : 0,
  reporter: [
    ['list'],
    ['html', { outputFolder: 'playwright-report', open: 'never' }],
  ],
  use: {
    baseURL: 'http://localhost:4173',
    headless: true,
    viewport: { width: 1440, height: 900 },
    trace: isCi ? 'on-first-retry' : 'off',
    screenshot: isCi ? 'only-on-failure' : 'off',
  },
  projects: [
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 1440, height: 900 },
        ...(chromiumChannel ? { channel: chromiumChannel } : {}),
        launchOptions: { args: ['--enable-precise-memory-info'] },
      },
    },
    {
      name: 'firefox',
      use: {
        ...devices['Desktop Firefox'],
        viewport: { width: 1440, height: 900 },
      },
    },
    {
      name: 'webkit',
      use: {
        ...devices['Desktop Safari'],
        viewport: { width: 1440, height: 900 },
      },
    },
  ],
  webServer: {
    command: 'pnpm preview',
    url: 'http://localhost:4173',
    reuseExistingServer: !isCi,
    timeout: 60_000,
  },
});
