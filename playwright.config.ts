import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir: './e2e',
  timeout: 30000,
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: 0,
  reporter: [
    ['list'],
    [
      'json',
      {
        outputFile: 'docs/verification/20261205-execution/browser-results.json',
      },
    ],
  ],
  use: {
    baseURL:
      process.env.TEST_URL ||
      'http://127.0.0.1:4173/special-admission-planner/',
    viewport: { width: 1280, height: 900 },
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
  },
  webServer: process.env.TEST_URL
    ? undefined
    : {
        command: 'npm run preview -- --host 127.0.0.1 --port 4173',
        url: 'http://127.0.0.1:4173/special-admission-planner/',
        reuseExistingServer: true,
      },
  outputDir: 'test-results',
});
