import { defineConfig } from '@playwright/test'

// 複数の作業ツリーで同時に動かせるよう、ポートを環境変数で変えられるようにする。
const port = Number(process.env.SPLAYER_E2E_PORT ?? 4173)
// `localhost` は、ブラウザによって IPv4 と IPv6 のどちらにもつながりうるため、アドレスで指定する。
const origin = `http://127.0.0.1:${port}`
const noWebCodecs = /\.no-webcodecs\.spec\.ts$/

export default defineConfig({
  testDir: 'tests/e2e',
  outputDir: 'test-results',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  workers: Number(process.env.SPLAYER_E2E_WORKERS ?? 6),
  timeout: 45_000,
  expect: { timeout: 10_000 },
  reporter: [['list'], ['./tests/e2e/browser-reporter.ts']],
  use: {
    baseURL: origin,
    viewport: { width: 1280, height: 720 },
    trace: 'retain-on-failure',
  },
  webServer: {
    command: `pnpm exec vite preview --host 127.0.0.1 --port ${port} --strictPort`,
    url: origin,
    reuseExistingServer: !process.env.CI,
  },
  projects: [
    { name: 'chrome', testIgnore: noWebCodecs, use: { browserName: 'chromium', channel: 'chrome' } },
    { name: 'edge', testIgnore: noWebCodecs, use: { browserName: 'chromium', channel: 'msedge' } },
    { name: 'firefox', testIgnore: noWebCodecs, use: { browserName: 'firefox' } },
    {
      name: 'firefox-no-webcodecs',
      testMatch: noWebCodecs,
      use: {
        browserName: 'firefox',
        launchOptions: { firefoxUserPrefs: { 'dom.media.webcodecs.enabled': false } },
      },
    },
  ],
})
