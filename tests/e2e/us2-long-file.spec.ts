import type { Browser, Page } from '@playwright/test'
import { observePlayback, playCalls } from './loudness-support'
import { chooseFiles, expect, expectPlaying, media, openApp, playback, test } from './support'

/** 30分の Opus を復号すると、約 690 MB になる(research.md の R2)。 */
const decodedMegabytes = (1800 * 48000 * 2 * 4) / 1e6

/** 描画と Worker を担うプロセスが使っているメモリの合計(MB)。 */
async function rendererMegabytes(browser: Browser): Promise<number> {
  const session = await browser.newBrowserCDPSession()
  try {
    const { processInfo } = await session.send('SystemInfo.getProcessInfo')
    const ids = processInfo.filter(({ type }) => type === 'renderer').map(({ id }) => id)
    const { execFile } = await import('node:child_process')
    const { promisify } = await import('node:util')
    const command = `(Get-Process -Id ${ids.join(',')} -ErrorAction SilentlyContinue | Measure-Object PrivateMemorySize64 -Sum).Sum`
    const { stdout } = await promisify(execFile)('pwsh', ['-NoProfile', '-Command', command])
    return Number(stdout) / 1e6
  } finally {
    await session.detach()
  }
}

const analysisEnded = (page: Page) => page.evaluate(() => window.playCalls.length > 0).catch(() => false)

test('SC-010、FR-039: 30分のファイルを最後まで解析し、補正して再生する', async ({
  page,
  browser,
  browserName,
}, testInfo) => {
  test.setTimeout(120_000)
  await observePlayback(page)
  await openApp(page)
  const measured = browserName === 'chromium' && process.platform === 'win32'
  const before = measured ? await rendererMegabytes(browser) : 0
  const started = performance.now()
  await chooseFiles(page, media('long.webm'))
  let peak = before
  while (measured && !(await analysisEnded(page))) peak = Math.max(peak, await rendererMegabytes(browser))
  await expect(page.getByTestId('analysis-progress')).toBeHidden({ timeout: 90_000 })
  await expect.poll(() => playCalls(page), { timeout: 90_000 }).toHaveLength(1)
  const seconds = (performance.now() - started) / 1000
  await expectPlaying(page)
  expect((await playback(page))?.volume).toBeLessThan(1)
  await expect(page.getByTestId('notice')).toHaveCount(0)

  const record = measured ? `、メモリの増加 ${Math.round(peak - before)} MB` : ''
  const description = `再生まで ${seconds.toFixed(1)} 秒${record}`
  testInfo.annotations.push({ type: '測定', description })
  console.log(`[${testInfo.project.name}] ${description}`)
  expect(peak - before).toBeLessThan(decodedMegabytes / 2)
})
