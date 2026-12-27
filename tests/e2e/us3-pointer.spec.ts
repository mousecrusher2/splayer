import type { Page } from '@playwright/test'
import { subtitle } from './captions-support'
import { createFinger, type Finger, type Point } from './finger'
import { setAnalysis } from './loudness-support'
import {
  button,
  chooseFiles,
  chooseHeldMedia,
  controls,
  expect,
  expectPaused,
  expectPlaying,
  expectTime,
  formatSeconds,
  holdMedia,
  holdReads,
  jumpTo,
  labels,
  media,
  openApp,
  playback,
  pointAt,
  rejectFirstPlay,
  rejectNextPlay,
  seekBar,
  settleMedia,
  showControls,
  test,
} from './support'

const surface = { x: 640, y: 240 }
const left = { x: 300, y: 240 }
const right = { x: 980, y: 240 }
const rate = async (page: Page) => (await playback(page))?.rate
const isFullscreen = (page: Page) => page.evaluate(() => document.fullscreenElement !== null)
const hidden = { timeout: 7000 }

test.use({ hasTouch: true })
test.beforeEach(async ({ page }) => {
  await openApp(page)
  await setAnalysis(page, false)
})

test.describe('マウス', () => {
  test.beforeEach(async ({ page }) => {
    await chooseFiles(page, media('video.mp4'))
    await expectPlaying(page)
  })

  test('クリックで、すぐに再生と一時停止を切り替える', async ({ page }) => {
    await page.mouse.click(surface.x, surface.y)
    await expect.poll(async () => (await playback(page))?.paused, { intervals: [20] }).toBe(true)
    await page.waitForTimeout(600)
    await expectPaused(page)
    await page.mouse.click(surface.x, surface.y)
    await expectPlaying(page)
  })

  test('ダブルクリックで全画面を切り替え、再生の状態は変わらない', async ({ page }) => {
    await page.mouse.dblclick(surface.x, surface.y)
    await expect.poll(() => isFullscreen(page)).toBe(true)
    await expectPlaying(page)
    await page.waitForTimeout(700)
    await page.mouse.dblclick(surface.x, surface.y)
    await expect.poll(() => isFullscreen(page)).toBe(false)
    await expectPlaying(page)
  })

  test('US3-3: 押したままの間だけ2倍速になり、離しても一時停止しない', async ({ page }) => {
    await page.mouse.move(surface.x, surface.y)
    await page.mouse.down()
    await expect.poll(() => rate(page)).toBe(2)
    await expectPlaying(page)
    // 映像の外で離しても、終わる。
    await page.mouse.move(5, 715)
    await page.mouse.up()
    await expect.poll(() => rate(page)).toBe(1)
    await page.waitForTimeout(400)
    await expectPlaying(page)
  })

  test('FR-022: クリックに続けて押したままにしても、離したときに全画面を切り替えない', async ({ page }) => {
    const clickAndHold = async () => {
      await page.mouse.click(surface.x, surface.y)
      await page.mouse.down({ clickCount: 2 })
      await expect.poll(() => rate(page)).toBe(2)
      await page.mouse.up({ clickCount: 2 })
      await expect.poll(() => rate(page)).toBe(1)
      await page.waitForTimeout(700)
    }
    await clickAndHold()
    expect(await isFullscreen(page)).toBe(false)
    // 1回目のクリックで一時停止した状態に戻る。
    await expectPaused(page)

    await page.mouse.dblclick(surface.x, surface.y)
    await expect.poll(() => isFullscreen(page)).toBe(true)
    await page.waitForTimeout(700)
    await clickAndHold()
    expect(await isFullscreen(page)).toBe(true)
  })

  test('US3-3: 右ボタンも押していても、左ボタンを離した時点で2倍速が終わる', async ({ page }) => {
    await page.mouse.move(surface.x, surface.y)
    await page.mouse.down()
    await expect.poll(() => rate(page)).toBe(2)
    await page.mouse.down({ button: 'right' })
    await page.mouse.up()
    await expect.poll(() => rate(page)).toBe(1)
    await page.mouse.up({ button: 'right' })
    await page.waitForTimeout(700)
    expect(await rate(page)).toBe(1)
    await expectPlaying(page)
  })

  test('FR-021: 右ボタンも押していても、左ボタンを短く押しただけなら、後から2倍速にならない', async ({
    page,
  }) => {
    await page.mouse.move(surface.x, surface.y)
    await page.mouse.down()
    await page.mouse.down({ button: 'right' })
    await page.mouse.up()
    await page.mouse.up({ button: 'right' })
    await page.waitForTimeout(700)
    expect(await rate(page)).toBe(1)
    await expectPaused(page)
  })

  test('一時停止中に押したままにすると、離したときに一時停止に戻る', async ({ page }) => {
    await page.keyboard.press('k')
    await expectPaused(page)
    await page.mouse.move(surface.x, surface.y)
    await page.mouse.down()
    await expect.poll(() => rate(page)).toBe(2)
    await expectPlaying(page)
    await page.mouse.up()
    await expectPaused(page)
    expect(await rate(page)).toBe(1)
  })

  test('FR-042: 末尾のダブルクリックは全画面だけを切り替え、クリックは先頭から再生する', async ({ page }) => {
    await jumpTo(page, -1)
    await expect.poll(async () => (await playback(page))?.ended).toBe(true)
    await page.mouse.dblclick(surface.x, surface.y)
    await expect.poll(() => isFullscreen(page)).toBe(true)
    await page.waitForTimeout(700)
    expect((await playback(page))?.ended).toBe(true)
    await page.mouse.dblclick(surface.x, surface.y)
    await expect.poll(() => isFullscreen(page)).toBe(false)
    await page.waitForTimeout(700)
    expect((await playback(page))?.ended).toBe(true)

    await page.mouse.click(surface.x, surface.y)
    await expectPlaying(page)
    await expectTime(page, 0, 3)
  })

  test('末尾で押したままにしても、何も起こらない', async ({ page }) => {
    await jumpTo(page, -1)
    await expect.poll(async () => (await playback(page))?.ended).toBe(true)
    await page.mouse.move(surface.x, surface.y)
    await page.mouse.down()
    await page.waitForTimeout(700)
    await page.mouse.up()
    await page.waitForTimeout(500)
    expect(await playback(page)).toMatchObject({ ended: true, rate: 1 })
  })
})

test('FR-003: 再生ボタンの表示中のダブルクリックは、全画面だけを切り替える', async ({ page }) => {
  await rejectFirstPlay(page)
  await page.reload()
  await chooseFiles(page, media('video.mp4'))
  await expect(page.getByTestId('start-button')).toBeVisible()
  await page.mouse.dblclick(left.x, left.y)
  await expect.poll(() => isFullscreen(page)).toBe(true)
  await page.waitForTimeout(700)
  await expectPaused(page)
  await expect(page.getByTestId('start-button')).toBeVisible()
  await page.mouse.click(left.x, left.y)
  await expectPlaying(page)
})

test.describe('タッチ', () => {
  let finger: Finger
  test.beforeEach(async ({ page, browserName }) => {
    await chooseFiles(page, media('video.mp4'))
    await expectPlaying(page)
    finger = await createFinger(page, browserName)
  })

  test('タップで操作部を表示し、もう一度タップすると隠す', async ({ page }) => {
    await expect(controls(page)).toBeHidden(hidden)
    await finger.tap(surface)
    await expect(controls(page)).toBeVisible()
    await page.waitForTimeout(500)
    await finger.tap(surface)
    await expect(controls(page)).toBeHidden({ timeout: 1000 })
    await expectPlaying(page)
  })

  test('US3-4: 押したままの間だけ2倍速になる', async ({ page }) => {
    await finger.down(surface)
    await expect.poll(() => rate(page)).toBe(2)
    await finger.up()
    await expect.poll(() => rate(page)).toBe(1)
    await page.waitForTimeout(400)
    await expectPlaying(page)
  })

  test('一時停止中に押したままにし、取り消されると、一時停止に戻る', async ({ page }) => {
    await page.keyboard.press('k')
    await expectPaused(page)
    await finger.down(surface)
    await expect.poll(() => rate(page)).toBe(2)
    await expectPlaying(page)
    await finger.cancel()
    await expectPaused(page)
    expect(await rate(page)).toBe(1)
  })

  test('US3-9: 左右のダブルタップで、10秒動く', async ({ page }) => {
    await jumpTo(page, 5)
    await page.keyboard.press('k')
    await expectPaused(page)
    const start = (await playback(page))?.currentTime ?? 0
    await finger.tap(right)
    await finger.tap(right)
    await expectTime(page, start + 10, 0.05, 0.05)
    await page.waitForTimeout(500)
    await finger.tap(left)
    await finger.tap(left)
    await expectTime(page, start, 0.05, 0.05)
    // 左と右を続けてタップしても、ダブルタップではない。
    await page.waitForTimeout(500)
    await finger.tap(left)
    await finger.tap(right)
    await page.waitForTimeout(400)
    await expectTime(page, start, 0.05, 0.05)
    await expectPaused(page)
  })

  test('シークバーのタップで、その位置に移動する', async ({ page }) => {
    await showControls(page)
    await finger.tap(await pointAt(seekBar(page), 0.5))
    await expectTime(page, 10)
    await expectPlaying(page)
  })
})

test('US3-10、US3-11: ダブルタップの秒数を設定すると、その秒数だけ動き、開き直しても保たれる', async ({
  page,
  browserName,
}) => {
  await showControls(page)
  await button(page, labels.settings).click()
  for (let i = 0; i < 9; i += 1) await button(page, labels.decreaseSeconds).click()
  await expect(page.getByText(formatSeconds(1), { exact: true })).toBeVisible()
  await expect(button(page, labels.decreaseSeconds)).toBeDisabled()
  for (let i = 0; i < 29; i += 1) await button(page, labels.increaseSeconds).click()
  await expect(page.getByText(formatSeconds(30))).toBeVisible()

  await page.reload()
  await showControls(page)
  await button(page, labels.settings).click()
  await expect(page.getByText(formatSeconds(30))).toBeVisible()
  await button(page, labels.settings).click()

  await chooseFiles(page, media('long.webm'))
  await expectPlaying(page)
  await jumpTo(page, 100)
  await page.keyboard.press('k')
  await expectPaused(page)
  const start = (await playback(page))?.currentTime ?? 0
  const finger = await createFinger(page, browserName)
  await finger.tap(right)
  await finger.tap(right)
  await expectTime(page, start + 30, 0.05, 0.05)
  await page.waitForTimeout(500)
  await finger.tap(left)
  await finger.tap(left)
  await expectTime(page, start, 0.05, 0.05)
})

declare global {
  interface Window {
    /** 解析の完了を、画面側に届ける。 */
    releaseAnalysis: () => void
  }
}

/** 解析が終わったことの通知を、`releaseAnalysis` を呼ぶまで画面側に届けない。ページを開く前に呼ぶ。 */
async function holdAnalysis(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const { promise, resolve } = Promise.withResolvers<void>()
    window.releaseAnalysis = resolve
    const NativeWorker = window.Worker
    window.Worker = class extends NativeWorker {
      // oxlint-disable-next-line accessor-pairs -- 画面側は代入するだけで、読まない。
      override set onmessage(receive: (event: MessageEvent) => void) {
        super.onmessage = (event) => {
          if (event.data.type === 'done') void promise.then(() => receive(event))
          else receive(event)
        }
      }
    }
  })
}

/**
 * 待っている間に1回タップして2回目を押し、`release` で再生が始まった直後に離す。2回目を長押しにしないため、
 * ページの中で続けて行う。離した時点の、1回目からの経過時間(ミリ秒)を返す。
 */
const tapAcrossStart = (page: Page, release: 'analysis' | 'data', { x, y }: Point): Promise<number> =>
  page.evaluate(
    async ([target, clientX, clientY]) => {
      const element = document.elementFromPoint(clientX, clientY)
      const video = document.querySelector('video')
      const init = { pointerType: 'touch', pointerId: 7, isPrimary: true, clientX, clientY }
      const send = (type: string) =>
        element?.dispatchEvent(new PointerEvent(type, { ...init, bubbles: true, cancelable: true }))
      const started = new Promise((resolve) => video?.addEventListener('play', resolve, { once: true }))
      send('pointerdown')
      send('pointerup')
      const tapped = performance.now()
      send('pointerdown')
      if (target === 'analysis') window.releaseAnalysis()
      else for (const read of window.heldReads) read.release()
      await started
      send('pointerup')
      return performance.now() - tapped
    },
    [release, x, y] as const,
  )

for (const [name, release] of [
  ['解析', 'analysis'],
  ['追加データの読み込み', 'data'],
] as const) {
  test(`FR-044: ${name}を待つ間に始めたタップは、再生が始まってから離してもシークにならない`, async ({
    page,
  }) => {
    await setAnalysis(page, true)
    await holdAnalysis(page)
    await holdReads(page, ['動画.en.vtt'])
    await page.reload()
    await chooseFiles(page, [media('video.mp4'), ...(release === 'data' ? [subtitle('動画.en.vtt')] : [])])
    await expect(page.locator('video')).toHaveCount(1)
    if (release === 'data') await page.evaluate(() => window.releaseAnalysis())
    await page.waitForTimeout(1000)
    expect(await playback(page)).toMatchObject({ currentTime: 0, paused: true })

    // 待っている間も、1回ごとに操作部の表示を切り替える。
    await showControls(page)
    const finger = await createFinger(page, 'synthetic')
    await finger.tap(right)
    await expect(controls(page)).toBeHidden({ timeout: 1000 })
    await finger.tap(right)
    await expect(controls(page)).toBeVisible({ timeout: 1000 })
    await page.waitForTimeout(500)

    expect(await tapAcrossStart(page, release, right)).toBeLessThan(500)
    await expectPlaying(page)
    await expectTime(page, 0, 3)
    // 再生が始まってからの2回は、ダブルタップになる。
    await page.waitForTimeout(500)
    await finger.tap(right)
    await finger.tap(right)
    await expectTime(page, 11, 4)
  })
}

/** ダブルクリックを待つ時間を延ばし、その間に確実にファイルを切り替えられるようにする。ページを開く前に呼ぶ。 */
async function extendClickWait(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const native = window.setTimeout as (...args: unknown[]) => number
    window.setTimeout = ((handler: unknown, delay?: number, ...rest: unknown[]) =>
      native(handler, delay === 300 ? 2000 : delay, ...rest)) as unknown as typeof setTimeout
  })
}

/** 末尾で止まった動画をクリックし、ダブルクリックを待つ間に別の動画へ切り替える。 */
async function switchAfterClick(page: Page, beforeSwitch?: () => Promise<void>): Promise<void> {
  await holdMedia(page)
  await extendClickWait(page)
  await page.reload()
  await chooseFiles(page, media('video.mp4'))
  await expectPlaying(page)
  await jumpTo(page, -0.5)
  await expect.poll(async () => (await playback(page))?.ended).toBe(true)
  await chooseHeldMedia(page, media('other.webm'))
  await beforeSwitch?.()
  await page.mouse.click(left.x, left.y)
  await settleMedia(page, 'loadeddata')
  await expect.poll(async () => (await playback(page))?.duration).toBeCloseTo(12, 0)
}

test('FR-003: 末尾でのクリックは、待つ間に切り替わった新しい動画の再生を止めない', async ({ page }) => {
  await switchAfterClick(page)
  await expectPlaying(page)
  await page.waitForTimeout(2200)
  await expectPlaying(page)
})

test('FR-003: 末尾でのクリックは、待つ間に切り替わり、拒否された再生を始めない', async ({ page }) => {
  await switchAfterClick(page, () => rejectNextPlay(page))
  await expect(page.getByTestId('start-button')).toBeVisible()
  await page.waitForTimeout(2200)
  await expectPaused(page)
  await expect(page.getByTestId('start-button')).toBeVisible()
})

test('US2-13: 解析中のクリックと長押しは効かず、再生開始後に離しても一時停止しない', async ({ page }) => {
  test.slow()
  await setAnalysis(page, true)
  await chooseFiles(page, media('long.webm'))
  await expect(page.getByTestId('analysis-progress')).toBeVisible()
  await page.mouse.click(surface.x, surface.y)
  await page.mouse.down()
  await page.waitForTimeout(700)
  expect(await playback(page)).toMatchObject({ currentTime: 0, paused: true, rate: 1 })
  await expect(page.getByTestId('analysis-progress')).toBeHidden({ timeout: 60_000 })
  await expectPlaying(page)
  expect(await rate(page)).toBe(1)
  await page.mouse.up()
  await page.waitForTimeout(400)
  await expectPlaying(page)
})
