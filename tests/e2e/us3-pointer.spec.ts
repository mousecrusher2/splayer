import type { CDPSession, Page } from '@playwright/test'
import { setAnalysis } from './loudness-support'
import {
  button,
  chooseFiles,
  controls,
  expect,
  expectPaused,
  expectPlaying,
  expectTime,
  jumpTo,
  labels,
  media,
  openApp,
  playback,
  pointAt,
  rejectFirstPlay,
  seekBar,
  showControls,
  test,
} from './support'

type Point = Readonly<{ x: number; y: number }>
type Finger = Readonly<{
  down: (point: Point) => Promise<void>
  up: () => Promise<void>
  cancel: () => Promise<void>
  tap: (point: Point) => Promise<void>
}>

/**
 * 1本の指。Chrome と Edge では CDP で本物のタッチを送り、Playwright がタッチに対応しない Firefox では、
 * PointerEvent を合成する。
 */
async function createFinger(page: Page, browserName: string): Promise<Finger> {
  let last: Point = { x: 0, y: 0 }
  let session: CDPSession | null = null
  if (browserName === 'chromium') session = await page.context().newCDPSession(page)
  const send = async (kind: 'Start' | 'End' | 'Cancel') => {
    if (session) {
      await session.send('Input.dispatchTouchEvent', {
        type: `touch${kind}`,
        touchPoints: kind === 'Start' ? [last] : [],
      })
      return
    }
    await page.evaluate(
      ([type, { x, y }]) => {
        const target = document.elementFromPoint(x, y)
        const init = { pointerType: 'touch', pointerId: 7, isPrimary: true, clientX: x, clientY: y }
        target?.dispatchEvent(new PointerEvent(type, { ...init, bubbles: true, cancelable: true }))
      },
      [{ Start: 'pointerdown', End: 'pointerup', Cancel: 'pointercancel' }[kind], last] as const,
    )
  }
  const down = async (point: Point) => {
    last = point
    await send('Start')
  }
  const up = () => send('End')
  return {
    down,
    up,
    cancel: () => send('Cancel'),
    tap: async (point) => {
      await down(point)
      await up()
    },
  }
}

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
  await expect(page.getByText('1秒', { exact: true })).toBeVisible()
  await expect(button(page, labels.decreaseSeconds)).toBeDisabled()
  for (let i = 0; i < 29; i += 1) await button(page, labels.increaseSeconds).click()
  await expect(page.getByText('30秒')).toBeVisible()

  await page.reload()
  await showControls(page)
  await button(page, labels.settings).click()
  await expect(page.getByText('30秒')).toBeVisible()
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
