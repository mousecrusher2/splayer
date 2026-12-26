import { analyzeOnce } from './cache-support'
import { gainFor, observePlayback, playCalls, workerRequests } from './loudness-support'
import { chooseFiles, expect, expectPlaying, media, openApp, playback, test, watchPage } from './support'

test('US4-1、SC-011: 記録を引き継ぐと、解析機能がなくても最初から補正する', async ({
  browser,
  playwright,
  baseURL,
}) => {
  if (!baseURL) throw new Error('baseURL がありません')
  // 解析機能が有効な、通常の Firefox で記録を作る。
  const capable = await playwright.firefox.launch()
  const source = await capable.newContext({ baseURL })
  const first = await source.newPage()
  await openApp(first)
  const [record] = await analyzeOnce(first, media('loud.mp4'))
  expect(record?.lufs).toBeCloseTo(20 * Math.log10(0.3), 1)
  const storageState = await source.storageState({ indexedDB: true })
  await capable.close()

  const context = await browser.newContext({ baseURL, storageState })
  const page = await context.newPage()
  const watch = { problems: [] }
  watchPage(page, watch, baseURL)
  await observePlayback(page)
  await openApp(page)
  await chooseFiles(page, media('loud.mp4'))
  await expectPlaying(page)
  expect(await workerRequests(page)).toEqual(['inspect'])
  const calls = await playCalls(page)
  expect(calls).toHaveLength(1)
  expect(calls[0]?.volume).toBeCloseTo(gainFor(20 * Math.log10(0.3)), 2)
  expect((await playback(page))?.volume).toBe(calls[0]?.volume)
  await expect(page.getByTestId('notice')).toHaveCount(0)
  expect(watch.problems).toEqual([])
  await context.close()
})
