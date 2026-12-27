import type { Page } from '@playwright/test'
import { readFrameNumber } from './frame-number'
import { setAnalysis } from './loudness-support'
import {
  chooseFiles,
  expect,
  expectPaused,
  expectPlaying,
  jumpTo,
  media,
  openApp,
  playback,
  test,
} from './support'

test.beforeEach(async ({ page }) => {
  await openApp(page)
  // フレームレートの調査は、解析をしなくても行う。
  await setAnalysis(page, false)
})

async function openFrames(page: Page, name: string): Promise<void> {
  await chooseFiles(page, media(name))
  await expectPlaying(page)
}

/** シークが終わり、その位置のフレームが画面に出るまで待つ。 */
async function settled(page: Page): Promise<number> {
  await page.waitForFunction(() => document.querySelector('video')?.seeking === false)
  await page.evaluate(
    () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
  )
  let shown = await readFrameNumber(page)
  await expect
    .poll(async () => {
      const previous = shown
      shown = await readFrameNumber(page)
      return shown === previous
    })
    .toBe(true)
  return shown
}

/** キーを1回ずつ押し、毎回ちょうど1フレーム動くことを確かめる。 */
async function expectSteps(page: Page, keys: string): Promise<void> {
  let shown = await settled(page)
  for (const [index, key] of keys.split('').entries()) {
    await page.keyboard.press(key)
    const expected = shown + (key === '.' ? 1 : -1)
    await expect
      .poll(() => readFrameNumber(page), { message: `${index + 1} 回目の「${key}」(${shown} から)` })
      .toBe(expected)
    shown = await settled(page)
    expect(shown).toBe(expected)
  }
}

/** `seconds` まで再生を進めてから、`k` で一時停止する。 */
async function pauseAt(page: Page, seconds: number): Promise<void> {
  await jumpTo(page, seconds)
  await expectPlaying(page)
  await page.waitForTimeout(400)
  await page.keyboard.press('k')
  await expectPaused(page)
}

for (const name of ['frames-23.976.webm', 'frames-29.97.mp4', 'frames-60.webm', 'frames-offset.mp4']) {
  test(`US3-7: ${name} で、一時停止とシークの後に1フレームずつ動く`, async ({ page }) => {
    await openFrames(page, name)
    // 整数の 24 fps で数えると、23.976 fps では 20.9 秒の付近で誤差が半フレームになる。
    const long = name === 'frames-23.976.webm'
    for (const seconds of long ? [20.5, 1780] : [8.3]) {
      await pauseAt(page, seconds)
      await expectSteps(page, '....,,,,,.')
      // 一時停止したままシークした後も、同じになる。
      await jumpTo(page, seconds + 0.4)
      await expectSteps(page, ',..,')
      await page.keyboard.press('k')
      await expectPlaying(page)
    }
  })

  test(`US3-7、FR-042: ${name} の末尾から1フレーム戻り、一時停止する`, async ({ page }) => {
    await openFrames(page, name)
    await jumpTo(page, -0.7)
    await expect.poll(async () => (await playback(page))?.ended).toBe(true)
    await expectSteps(page, ',,,.')
    await expectPaused(page)
    // 一時停止に移っているので、シークしても再開しない。
    await page.keyboard.press('ArrowLeft')
    await expectPaused(page)
  })
}

test('FR-019: 音声だけのファイルでは何も起こらない', async ({ page }) => {
  await openFrames(page, 'audio.m4a')
  await page.keyboard.press('k')
  await expectPaused(page)
  const before = await playback(page)
  await page.keyboard.press('.')
  await page.keyboard.press(',')
  await page.waitForTimeout(300)
  expect(await playback(page)).toEqual(before)
})

test('FR-019: 再生中は動かない', async ({ page }) => {
  await openFrames(page, 'frames-29.97.mp4')
  await page.keyboard.press(',')
  await page.keyboard.press('.')
  await expectPlaying(page)
})

test('FR-019: 長く続くフレームの途中で一時停止しても、位置が戻らない', async ({ page }) => {
  await openFrames(page, 'frames-variable.webm')
  // 60 番のフレームは、2秒から7秒まで続く。
  await jumpTo(page, 1.5)
  await expect.poll(async () => (await playback(page))?.currentTime).toBeGreaterThan(4)
  const before = (await playback(page))?.currentTime ?? 0
  await page.keyboard.press('k')
  await expectPaused(page)
  expect((await playback(page))?.currentTime).toBeGreaterThanOrEqual(before)
})
