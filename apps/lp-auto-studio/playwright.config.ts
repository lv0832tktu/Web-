import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: './tests',
  testMatch: '**/*.spec.ts',
  workers: 1,
  use: {
    baseURL: 'http://127.0.0.1:3151',
    launchOptions: { executablePath: process.env.STUDIO_CHROMIUM },
    trace: 'retain-on-failure',
  },
  webServer: {
    command: 'npm run start -- --hostname 127.0.0.1 --port 3151',
    url: 'http://127.0.0.1:3151',
    env: { STUDIO_DELIVERY_ENABLED: 'true' },
    timeout: 30_000,
  },
})
