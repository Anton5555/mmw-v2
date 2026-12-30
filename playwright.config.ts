import { defineConfig, devices } from '@playwright/test';
import { ARGENTINA_TIME_ZONE } from './src/lib/utils/daily-recommendation';

// Run it with `pnpm test:e2e`, which starts the database and the servers.
export default defineConfig({
  testDir: 'tests/e2e',
  outputDir: 'test-results/playwright',
  // One worker, so tests never race for the same rows.
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  forbidOnly: !!process.env.CI,
  // A nightly runner can be slow; it only costs time when something is wrong.
  expect: { timeout: 10_000 },
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    locale: 'es-AR',
    timezoneId: ARGENTINA_TIME_ZONE,
    // public/sw.js would answer requests before the fixtures see them.
    serviceWorkers: 'block',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'setup', testMatch: 'auth.setup.ts' },
    { name: 'phone', use: devices['Pixel 7'], dependencies: ['setup'] },
    {
      name: 'desktop',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 } },
      dependencies: ['setup'],
    },
  ],
});
