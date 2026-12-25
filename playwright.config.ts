import { defineConfig } from '@playwright/test';

const PORT = 5179;
const phone = { viewport: { width: 390, height: 700 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true };

export default defineConfig({
  testDir: 'tests/e2e',
  outputDir: 'tests/e2e/shots',
  timeout: 60_000,
  // The card is a real-time show: running several at once would slow all of them down.
  workers: 1,
  reporter: 'list',
  use: {
    baseURL: `http://localhost:${PORT}/`,
    channel: 'chrome',
    locale: 'ja-JP',
    launchOptions: { args: ['--enable-gpu', '--ignore-gpu-blocklist'] },
  },
  projects: [
    { name: 'phone', use: phone },
    { name: 'small phone', use: { ...phone, viewport: { width: 320, height: 520 } }, testMatch: /layout/ },
    { name: 'phone on its side', use: { ...phone, viewport: { width: 740, height: 340 } }, testMatch: /layout/ },
    { name: 'computer', use: { viewport: { width: 1366, height: 700 } } },
  ],
  webServer: {
    command: 'npm run build && npm run preview',
    port: PORT,
    reuseExistingServer: true,
    timeout: 120_000,
  },
});
