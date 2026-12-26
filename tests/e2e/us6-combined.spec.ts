import type { Page } from '@playwright/test'
import { readRecords } from './cache-support'
import {
  captionList,
  chooseCaptions,
  expectCaptions,
  openCaptionList,
  pauseAt,
  subtitle,
} from './captions-support'
import { gainFor, observePlayback, playCalls, setAnalysis } from './loudness-support'
import {
  button,
  chooseFiles,
  chooseHeldMedia,
  expect,
  expectPlaying,
  expectTime,
  holdMedia,
  holdReads,
  labels,
  media,
  messages,
  notice,
  openApp,
  playback,
  releaseRead,
  seekBar,
  settleMedia,
  showControls,
  test,
  ytdlp,
} from './support'

const loudGain = gainFor(20 * Math.log10(0.3))
const progress = (page: Page) => page.getByTestId('analysis-progress')

/** `names` の読み取りを止めた状態で開き直す。 */
async function openHolding(page: Page, names: string[]): Promise<void> {
  await observePlayback(page)
  await holdReads(page, names)
  await openApp(page)
}

/** 解析が終わり、動画データの読み込みだけを待っている状態にする。 */
async function waitOnlyForData(page: Page): Promise<void> {
  await chooseFiles(page, [media('loud.mp4'), subtitle('動画.en.vtt')])
  // 解析の結果は、終わるとすぐに保存される。
  await expect.poll(async () => (await readRecords(page)).length).toBe(1)
  await page.waitForTimeout(300)
  expect(await playCalls(page)).toEqual([])
}

test('US1-13: 再生できない動画を字幕と一緒に指定しても、元の動画と字幕が続く', async ({ page }) => {
  await openApp(page)
  await setAnalysis(page, false)
  await chooseFiles(page, [media('video.mp4'), subtitle('動画.en.vtt')])
  await expectPlaying(page)
  await page.keyboard.press('c')
  await expectCaptions(page, 'English line 1')
  await chooseFiles(page, [media('broken.mp4'), subtitle('revised/動画.en.vtt')])
  await expect(notice(page, messages.unplayableMedia('broken.mp4'))).toBeVisible()
  await expectPlaying(page)
  await pauseAt(page, 6)
  await expectCaptions(page, 'English line 2')
  await expect((await openCaptionList(page)).getByRole('button')).toHaveCount(2)
})

test('US1-13、FR-005: 再生できないと分かるまで長くかかっても、元の動画と字幕が続く', async ({ page }) => {
  await holdMedia(page)
  await openApp(page)
  await setAnalysis(page, false)
  await chooseFiles(page, [media('video.mp4'), subtitle('動画.en.vtt')])
  await expectPlaying(page)
  await page.keyboard.press('c')
  await chooseHeldMedia(page, media('other.webm'))
  await page.waitForTimeout(3500)
  await settleMedia(page, 'error')
  await expect(notice(page, messages.unplayableMedia('other.webm'))).toBeVisible()
  await expectPlaying(page)
  expect((await playback(page))?.duration).toBeCloseTo(20, 0)
  await pauseAt(page, 6)
  await expectCaptions(page, 'English line 2')
})

test('US2-10: 解析中に字幕と .info.json を加えると、両方が使える状態で、補正して1回だけ始まる', async ({
  page,
}) => {
  test.slow()
  await observePlayback(page)
  await openApp(page)
  await page.keyboard.press('c')
  await chooseFiles(page, media('long.webm'))
  await expect(progress(page)).toBeVisible()
  await chooseFiles(page, [subtitle('動画.en.vtt'), ytdlp('sample.info.json')])
  await expect(progress(page)).toBeHidden({ timeout: 60_000 })
  await expectPlaying(page)
  await showControls(page)
  await expect(page.getByTestId('heatmap')).toBeVisible()
  await expectCaptions(page, 'English line 1')
  const calls = await playCalls(page)
  expect(calls).toHaveLength(1)
  expect(calls[0]?.volume).toBeLessThan(1)
})

test('解析中に加えた字幕が読み取れなくても、通知して、解析が終われば始まる', async ({ page }) => {
  test.slow()
  await observePlayback(page)
  await openApp(page)
  await chooseFiles(page, media('long.webm'))
  await expect(progress(page)).toBeVisible()
  await chooseFiles(page, subtitle('broken/動画.ja.vtt'))
  await expect(notice(page, messages.unreadableData('動画.ja.vtt'))).toBeVisible()
  await expect(progress(page)).toBeVisible()
  await expect(progress(page)).toBeHidden({ timeout: 60_000 })
  await expectPlaying(page)
  expect(await playCalls(page)).toHaveLength(1)
})

test('US2-13、FR-044: 読み込みだけを待つ間の操作は効かず、音量と字幕は開始時から反映する', async ({
  page,
}) => {
  await openHolding(page, ['動画.en.vtt'])
  await waitOnlyForData(page)
  await showControls(page)
  await expect(button(page, labels.play)).toBeDisabled()
  await expect(seekBar(page)).toHaveAttribute('aria-disabled', 'true')
  for (const key of ['k', ' ', 'ArrowRight', '5', 'End', '.', 'Control+ArrowRight'])
    await page.keyboard.press(key)
  await page.mouse.click(640, 240)
  expect(await playback(page)).toMatchObject({ currentTime: 0, paused: true, rate: 1 })
  // 待っている間に始めた長押しは、再生が始まった後に離しても、何も起こさない。
  await page.keyboard.down(' ')
  await page.waitForTimeout(700)
  expect(await playback(page)).toMatchObject({ currentTime: 0, paused: true, rate: 1 })
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('c')
  expect(await playCalls(page)).toEqual([])

  await releaseRead(page, '動画.en.vtt')
  await expectPlaying(page)
  const calls = await playCalls(page)
  expect(calls).toHaveLength(1)
  expect(calls[0]?.time).toBe(0)
  expect(calls[0]?.volume).toBeCloseTo(0.95 * loudGain, 2)
  await page.keyboard.up(' ')
  await page.waitForTimeout(300)
  await expectPlaying(page)
  expect((await playback(page))?.rate).toBe(1)
  await expectCaptions(page, 'English line 1')
})

test('解析より先に読み込みが終わっても、1回だけ再生が始まる', async ({ page }) => {
  await openHolding(page, [])
  await chooseFiles(page, [media('loud.mp4'), subtitle('動画.en.vtt')])
  await expectPlaying(page)
  await page.waitForTimeout(500)
  const calls = await playCalls(page)
  expect(calls).toHaveLength(1)
  expect(calls[0]?.volume).toBeCloseTo(loudGain, 2)
})

test('FR-038: 読み込みを待つ間にオプトアウトすると、補正してすぐに始まる', async ({ page }) => {
  await openHolding(page, ['動画.en.vtt'])
  await waitOnlyForData(page)
  await setAnalysis(page, false)
  await expectPlaying(page)
  const calls = await playCalls(page)
  expect(calls).toHaveLength(1)
  expect(calls[0]?.volume).toBeCloseTo(loudGain, 2)
  // 遅れて読み込めた字幕は、再生を止めずに使えるようになる。
  await page.keyboard.press('c')
  await releaseRead(page, '動画.en.vtt')
  await expectPlaying(page)
  await pauseAt(page, 2)
  await expectCaptions(page, 'English line 1')
  expect(await playCalls(page)).toHaveLength(1)
})

test('FR-028: 切り替えた後に古い字幕の読み込みが終わっても、新しい動画は変わらない', async ({ page }) => {
  await openHolding(page, ['動画.fr.srt', '動画.ja.vtt'])
  await setAnalysis(page, false)
  await chooseFiles(page, [media('video.mp4'), subtitle('動画.fr.srt'), subtitle('動画.ja.vtt')])
  await expectPlaying(page)
  await page.keyboard.press('c')
  await chooseFiles(page, [media('other.webm'), subtitle('動画.en.vtt')])
  await expect.poll(async () => (await playback(page))?.duration).toBeLessThan(15)
  await expectPlaying(page)
  await pauseAt(page, 2)
  await expectCaptions(page, 'English line 1')
  await releaseRead(page, '動画.fr.srt')
  await releaseRead(page, '動画.ja.vtt')
  await page.waitForTimeout(300)
  await expectCaptions(page, 'English line 1')
  await expect((await openCaptionList(page)).getByRole('button')).toHaveText([labels.captionsOff, '英語'])
  await expectTime(page, 2, 0.1)
  await expect(page.getByTestId('notice')).toHaveCount(0)
})

test('US3-13: 読み込みを待つ間に全画面で字幕の一覧を開いても、Esc の動作は変わらない', async ({ page }) => {
  await openHolding(page, ['動画.en.vtt'])
  await waitOnlyForData(page)
  const isFullscreen = () => page.evaluate(() => document.fullscreenElement !== null)
  await page.keyboard.press('f')
  await expect.poll(isFullscreen).toBe(true)
  await openCaptionList(page)
  await page.keyboard.press('Escape')
  await expect.poll(isFullscreen).toBe(false)
  await page.waitForTimeout(400)
  await expect(captionList(page)).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(captionList(page)).toBeHidden()
  await releaseRead(page, '動画.en.vtt')
  await expectPlaying(page)
  await chooseCaptions(page, '英語')
})
