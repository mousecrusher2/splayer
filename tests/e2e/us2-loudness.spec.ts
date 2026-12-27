import type { Page } from '@playwright/test'
import { formatRate } from '../../src/components/messages'
import { analyzeOnce, replaceRecords } from './cache-support'
import {
  gainFor,
  observePlayback,
  outputLoudness,
  playCalls,
  setAnalysis,
  workerRequests,
} from './loudness-support'
import {
  button,
  chooseFiles,
  chooseHeldMedia,
  controls,
  expect,
  expectPaused,
  expectPlaying,
  expectTime,
  holdMedia,
  jumpTo,
  labels,
  media,
  messages,
  notice,
  openApp,
  playback,
  pointAt,
  rejectFirstPlay,
  seekBar,
  settleMedia,
  showControls,
  test,
} from './support'

/** 素材の大きさ。両チャンネルの振幅が同じ 1 kHz の正弦波なので、振幅の dB に等しい。 */
const loudLufs = 20 * Math.log10(0.3)
const quietLufs = 20 * Math.log10(0.03)
const longFile = media('long.webm')
/** 30分のファイルの解析を待つ時間。Firefox では、並行して動かすと長くかかる。 */
const analysis = { timeout: 60_000 }

const progress = (page: Page) => page.getByTestId('analysis-progress')
/** 進み具合を割合で示す、解析中の文。後ろには、部品が読み上げのために見えない文字を加える。 */
function progressText(): RegExp {
  const sample = messages.analyzing(0.42)
  expect(sample).toContain('42%')
  return new RegExp(`^${sample.replaceAll(/[()]/g, '\\$&').replace('42', '\\d+')}`)
}
const volume = async (page: Page) => (await playback(page))?.volume
const record = (page: Page, channels = 2) => page.evaluate((count) => window.recordNext(count), channels)

test.beforeEach(async ({ page }) => {
  await observePlayback(page)
  await openApp(page)
})

test('US2-1: -24 LUFS より大きければ、最初の瞬間から下げて -24 LUFS にする', async ({ page }) => {
  await record(page)
  await chooseFiles(page, media('loud.mp4'))
  await expectPlaying(page)
  const calls = await playCalls(page)
  expect(calls).toHaveLength(1)
  expect(calls[0]?.volume).toBeCloseTo(gainFor(loudLufs), 2)
  expect(Math.abs((await outputLoudness(page)) + 24)).toBeLessThanOrEqual(0.5)
  await expect(page.getByTestId('notice')).toHaveCount(0)
})

test('US2-2: -24 LUFS 以下なら、元の音量のまま再生する', async ({ page }) => {
  await record(page)
  await chooseFiles(page, media('quiet.mp4'))
  await expectPlaying(page)
  expect(await volume(page)).toBe(1)
  expect(Math.abs((await outputLoudness(page)) - quietLufs)).toBeLessThanOrEqual(0.5)
})

for (const [name, channels] of [
  ['surround-5.0.m4a', 5],
  ['surround-5.1.m4a', 6],
  ['he-aac.m4a', 2],
  ['loud.ogg', 2],
] as const) {
  test(`SC-001: ${name} も -24 LUFS になる`, async ({ page }) => {
    await record(page, channels)
    await chooseFiles(page, media(name))
    await expectPlaying(page)
    expect(await volume(page)).toBeLessThan(1)
    expect(Math.abs((await outputLoudness(page)) + 24)).toBeLessThanOrEqual(0.5)
    await expect(page.getByTestId('notice')).toHaveCount(0)
  })
}

test('SC-009: 24ビットの WAV も、同じ音の16ビットの WAV と同じ量だけ補正する', async ({ page }) => {
  const [expected] = await analyzeOnce(page, media('loud-s16.wav'))
  expect(expected?.lufs).toBeCloseTo(loudLufs, 1)
  await replaceRecords(page, [])

  const [actual] = await analyzeOnce(page, media('loud-s24.wav'))
  // 16ビットの整数を小数にする計算が、ブラウザによってわずかに異なる。
  expect(actual?.lufs).toBeCloseTo(expected?.lufs as number, 3)
  expect(await volume(page)).toBeCloseTo(gainFor(loudLufs), 2)
  await expect(page.getByTestId('notice')).toHaveCount(0)
})

test('US2-4、US2-5: シークと速度では補正量が変わらず、音量は補正後の音に掛かる', async ({ page }) => {
  await chooseFiles(page, media('loud.mp4'))
  await expectPlaying(page)
  const corrected = (await volume(page)) ?? 0
  await jumpTo(page, 6)
  await showControls(page)
  await button(page, labels.rate).click()
  await button(page, formatRate(0.5)).click()
  await expect.poll(async () => (await playback(page))?.rate).toBe(0.5)
  expect(await volume(page)).toBe(corrected)

  const half = await pointAt(page.getByTestId('volume'), 0.5)
  await page.mouse.click(half.x, half.y)
  await expect.poll(() => volume(page)).toBeLessThan(corrected)
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('splayer.settings') ?? '').volume)
  expect(await volume(page)).toBeCloseTo(corrected * stored, 5)
})

test('US2-3: 解析が終わるまで再生せず、進み具合を示す', async ({ page }) => {
  test.slow()
  await chooseFiles(page, longFile)
  await expect(progress(page)).toHaveText(progressText())
  expect(await playCalls(page)).toHaveLength(0)
  await expectPaused(page)
  await expect(progress(page)).toBeHidden(analysis)
  await expectPlaying(page)
  expect(await playCalls(page)).toHaveLength(1)
  expect(await volume(page)).toBeLessThan(1)
})

test('US2-6: オプトアウト中は、解析せずに元の音量で再生する', async ({ page }) => {
  // 最初のファイルを開く前でも、オプトアウトできる。
  await setAnalysis(page, false)
  await chooseFiles(page, longFile)
  await expectPlaying(page)
  expect(await volume(page)).toBe(1)
  expect(await workerRequests(page)).toEqual(['inspect'])
  await expect(page.getByTestId('notice')).toHaveCount(0)
})

test('FR-009: 設定画面を開いている間は、操作部も設定画面も消えない', async ({ page }) => {
  await showControls(page)
  await button(page, labels.settings).click()
  await page.waitForTimeout(4500)
  await expect(controls(page)).toBeVisible()
  await expect(page.getByRole('checkbox', { name: labels.analyzeLoudness })).toBeVisible()
})

test('US2-13: 解析中は再生とシークの操作を無視し、変更した音量で始める', async ({ page }) => {
  test.slow()
  await chooseFiles(page, longFile)
  await expect(progress(page)).toBeVisible()
  await showControls(page)
  await expect(button(page, labels.play)).toBeDisabled()
  const middle = await pointAt(seekBar(page), 0.5)
  await page.mouse.click(middle.x, middle.y)
  const half = await pointAt(page.getByTestId('volume'), 0.5)
  await page.mouse.click(half.x, half.y)
  expect(await playback(page)).toMatchObject({ currentTime: 0, paused: true })
  await expect(progress(page)).toBeHidden(analysis)
  await expectPlaying(page)
  await expectTime(page, 0, 3)
  const calls = await playCalls(page)
  expect(calls).toHaveLength(1)
  expect(calls[0]).toMatchObject({ time: 0 })
  expect(calls[0]?.volume).toBeLessThan(0.55)
})

test('US2-14、FR-005: 再生できないと分かるまで長くかかっても、元の解析を続ける', async ({ page }) => {
  test.slow()
  await holdMedia(page)
  await page.reload()
  await chooseFiles(page, longFile)
  await expect(progress(page)).toBeVisible()
  await chooseHeldMedia(page, media('other.webm'))
  await page.waitForTimeout(3500)
  await settleMedia(page, 'error')
  await expect(notice(page, messages.unplayableMedia('other.webm'))).toBeVisible()
  await expect(progress(page)).toBeHidden(analysis)
  await expectPlaying(page)
  expect((await playback(page))?.duration).toBeCloseTo(1800, 0)
  expect(await volume(page)).toBeLessThan(1)
  expect(await workerRequests(page)).toEqual(['inspect', 'analyze'])
})

test('US2-14: 解析中に再生できない動画を指定しても、元の解析を続ける', async ({ page }) => {
  test.slow()
  await chooseFiles(page, longFile)
  await expect(progress(page)).toBeVisible()
  await chooseFiles(page, media('broken.mp4'))
  await expect(notice(page, messages.unplayableMedia('broken.mp4'))).toBeVisible()
  await expect(progress(page)).toBeHidden(analysis)
  await expectPlaying(page)
  expect((await playback(page))?.duration).toBeCloseTo(1800, 0)
  expect(await volume(page)).toBeLessThan(1)
  // 解析をやり直していない。
  expect(await workerRequests(page)).toEqual(['inspect', 'analyze'])
})

test('解析中にオプトアウトすると、元の音量ですぐに始まる', async ({ page }) => {
  await chooseFiles(page, longFile)
  await expect(progress(page)).toBeVisible()
  await setAnalysis(page, false)
  await expectPlaying(page)
  await expect(progress(page)).toBeHidden()
  expect(await volume(page)).toBe(1)
  await expect(page.getByTestId('notice')).toHaveCount(0)
})

for (const name of ['silent.mp4', 'no-audio.mp4']) {
  test(`${name} は、通知せずに元の音量で再生する`, async ({ page }) => {
    await chooseFiles(page, media(name))
    await expectPlaying(page)
    expect(await volume(page)).toBe(1)
    await expect(page.getByTestId('notice')).toHaveCount(0)
  })
}

test('US1-12: 自動再生が拒否されても、ボタン1回で、再解析せずに補正された音量で始まる', async ({ page }) => {
  await rejectFirstPlay(page)
  await page.reload()
  await chooseFiles(page, media('loud.mp4'))
  const start = page.getByTestId('start-button')
  await expect(start).toBeVisible()
  await start.click()
  await expectPlaying(page)
  expect(await volume(page)).toBeCloseTo(gainFor(loudLufs), 2)
  expect(await workerRequests(page)).toEqual(['inspect', 'analyze'])
})

test('FR-037: 解析中に閉じても、保存した位置を失わない', async ({ page }) => {
  await setAnalysis(page, false)
  await chooseFiles(page, longFile)
  await expectPlaying(page)
  await jumpTo(page, 100)
  await expectTime(page, 100)
  await showControls(page)
  await button(page, labels.pause).click()
  await expectPaused(page)

  await page.reload()
  await setAnalysis(page, true)
  await chooseFiles(page, longFile)
  await expect(progress(page)).toBeVisible()

  await page.reload()
  await setAnalysis(page, false)
  await chooseFiles(page, longFile)
  await expectPlaying(page)
  await expectTime(page, 100, 4)
})
