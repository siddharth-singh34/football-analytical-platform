import { defineConfig } from '@playwright/test'

const port = process.env.PLAYWRIGHT_PORT || '5186'
const baseURL = `http://127.0.0.1:${port}`
const server = process.env.PLAYWRIGHT_PREVIEW ? 'preview' : 'dev'

export default defineConfig({
  testDir: './tests',
  testMatch: '**/*.spec.ts',
  timeout: 90_000,
  use: {
    baseURL,
    browserName: 'chromium',
    channel: process.env.PLAYWRIGHT_CHANNEL || undefined,
  },
  webServer: {
    command: `npm run ${server} -- --host 127.0.0.1 --port ${port} --strictPort --bypass-lock`,
    url: baseURL,
    timeout: 45_000,
    reuseExistingServer: !process.env.CI,
  },
})
