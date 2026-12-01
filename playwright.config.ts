import { defineConfig } from '@playwright/test'

const baseURL = 'http://127.0.0.1:5186'
const server = process.env.PLAYWRIGHT_PREVIEW ? 'preview' : 'dev'

export default defineConfig({
  testDir: './tests',
  timeout: 90_000,
  use: {
    baseURL,
    browserName: 'chromium',
    channel: process.env.PLAYWRIGHT_CHANNEL || undefined,
  },
  webServer: {
    command: `npm run ${server} -- --host 127.0.0.1 --port 5186 --strictPort --bypass-lock`,
    url: baseURL,
    timeout: 45_000,
  },
})
