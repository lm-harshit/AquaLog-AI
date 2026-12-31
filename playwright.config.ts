import { defineConfig } from '@playwright/test'
export default defineConfig({
  testDir: 'tests',
  testMatch: '**/*.spec.ts',
  globalTeardown: './tests/cleanup.ts',
  workers: 1,
  timeout: 90000,
  expect: { timeout: 15000 },
  use: {
    channel: process.env.PW_CHANNEL || 'chrome',
    baseURL: 'http://localhost:5180',
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
  },
  webServer: {
    command: 'npx --no-install tsx scripts/browser-server.ts',
    url: 'http://localhost:5180',
    reuseExistingServer: false,
    timeout: 120000,
  },
})
