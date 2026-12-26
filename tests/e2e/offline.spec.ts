import { readRecords } from './cache-support'
import { captions, chooseCaptions, subtitle } from './captions-support'
import { gainFor, observePlayback, setAnalysis, workerRequests } from './loudness-support'
import { expectColor } from './pixels'
import {
  chooseFiles,
  expect,
  expectPaused,
  expectPlaying,
  expectTime,
  jumpTo,
  media,
  openApp,
  playback,
  pointAt,
  seekBar,
  showControls,
  test,
  ytdlp,
} from './support'

const loudGain = gainFor(20 * Math.log10(0.3))

test('SC-005: 開いた後に通信を切っても、すべての機能が動く', async ({ page, context }) => {
  test.slow()
  await observePlayback(page)
  await openApp(page)
  await context.setOffline(true)
  expect(await page.evaluate(() => navigator.onLine)).toBe(false)
  const analyses = async () => (await workerRequests(page)).filter((type) => type === 'analyze').length
  const progress = page.getByTestId('analysis-progress')

  // 解析を始め、途中で別のファイルに切り替えて中止する。
  await chooseFiles(page, media('long.webm'))
  await expect(progress).toBeVisible()
  await chooseFiles(page, media('loud.mp4'))
  await expect(progress).toBeHidden()
  await expectPlaying(page)
  expect((await playback(page))?.volume).toBeCloseTo(loudGain, 2)
  await expect.poll(async () => (await readRecords(page)).length).toBe(1)

  // シークする。
  await showControls(page)
  const middle = await pointAt(seekBar(page), 0.5)
  await page.mouse.click(middle.x, middle.y)
  const half = ((await playback(page))?.duration ?? 0) / 2
  await expectTime(page, half)
  await page.keyboard.press('k')
  await expectPaused(page)

  // 中止したファイルを解析し直す。
  await chooseFiles(page, media('long.webm'))
  await expect(progress).toBeVisible()
  expect(await analyses()).toBe(3)

  // 同じファイルをもう一度指定すると、解析せずに、保存した位置から始まる。
  await chooseFiles(page, media('loud.mp4'))
  await expectPlaying(page)
  await expectTime(page, half, 3)
  expect(await analyses()).toBe(3)
  expect((await playback(page))?.volume).toBeCloseTo(loudGain, 2)

  // それぞれのデータを加える。
  await chooseFiles(page, media('video.mp4'))
  await expect.poll(async () => (await playback(page))?.duration).toBeGreaterThan(15)
  await expectPlaying(page)
  await chooseFiles(page, ytdlp('sample.info.json'))
  await chooseFiles(page, ytdlp('sample.mhtml'))
  await chooseFiles(page, [subtitle('動画.en.vtt'), subtitle('動画.ja.json3')])
  await showControls(page)
  await expect(page.getByTestId('heatmap')).toBeVisible()
  await expect(page.getByTestId('chapter-mark')).toHaveCount(4)
  await chooseCaptions(page, '英語')
  await jumpTo(page, 2)
  await expect(captions(page)).toHaveText('English line 1')
  await showControls(page)
  const { x, y } = await pointAt(seekBar(page), 5.05 / 20)
  await page.mouse.move(x, y)
  await expectColor(page, page.getByTestId('storyboard-frame'), '#ffff00')

  await setAnalysis(page, false)
  await chooseFiles(page, [media('audio.m4a'), ytdlp('thumbnails/medium.webp')])
  await expectPlaying(page)
  await expectColor(page, page.getByTestId('player'), '#00ff00', [0.5, 0.15])
  await expect(page.getByTestId('notice')).toHaveCount(0)
})
