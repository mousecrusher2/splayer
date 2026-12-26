import type { Page } from '@playwright/test'
import { formatRate } from '../../src/components/messages'
import { createFinger } from './finger'
import { setAnalysis } from './loudness-support'
import {
  button,
  chooseFiles,
  controls,
  expect,
  expectPaused,
  expectPlaying,
  expectTime,
  labels,
  media,
  openApp,
  playback,
  pointAt,
  seekBar,
  showControls,
  test,
  ytdlp,
} from './support'

/** 操作部が消えるまで待つ時間。消えるまでの3秒に、余裕を加える。 */
const hidden = { timeout: 7000 }

const isFullscreen = (page: Page) => page.evaluate(() => document.fullscreenElement !== null)

/** 映像の要素の枠と、その中に実際に描かれる映像の下端。 */
const videoBox = (page: Page) =>
  page.evaluate(() => {
    const video = document.querySelector('video')
    if (!video) throw new Error('動画がありません')
    const { x, y, width, height } = video.getBoundingClientRect()
    const scale = Math.min(width / video.videoWidth, height / video.videoHeight)
    const drawn = video.videoHeight * scale
    return { x, y, width, height, drawnBottom: y + (height + drawn) / 2, windowHeight: innerHeight }
  })

test.beforeEach(async ({ page }) => openApp(page))

test('US1-3: 操作部は映像の下端に重なり、映像の位置と大きさを変えない', async ({ page }) => {
  await chooseFiles(page, media('video.mp4'))
  await expectPlaying(page)
  await showControls(page)
  const shown = await videoBox(page)
  const bar = await controls(page).boundingBox()
  expect((bar?.y ?? 0) + (bar?.height ?? 0)).toBeCloseTo(shown.y + shown.height, 0)
  await expect(controls(page)).toBeHidden(hidden)
  expect(await videoBox(page)).toEqual(shown)
})

test('US1-4: 全画面では、映像の下に余白があっても画面の一番下に表示する', async ({ page }) => {
  await chooseFiles(page, media('wide.mp4'))
  await expectPlaying(page)
  await showControls(page)
  await button(page, labels.fullscreen).click()
  await expect.poll(() => isFullscreen(page)).toBe(true)
  await showControls(page)
  const video = await videoBox(page)
  const bar = await controls(page).boundingBox()
  expect(video.drawnBottom).toBeLessThan(video.windowHeight - 20)
  expect((bar?.y ?? 0) + (bar?.height ?? 0)).toBeCloseTo(video.windowHeight, 0)
  await expect(controls(page)).toBeHidden(hidden)
  expect(await videoBox(page)).toEqual(video)
})

test('US1-5、US1-6: 操作がなければ操作部が消え、操作があると現れる', async ({ page }) => {
  await chooseFiles(page, media('video.mp4'))
  await expectPlaying(page)
  await showControls(page)
  await expect(controls(page)).toBeHidden(hidden)

  await page.mouse.move(300, 300)
  await expect(controls(page)).toBeVisible()
  await expect(controls(page)).toBeHidden(hidden)

  await page.keyboard.press('Shift')
  await expect(controls(page)).toBeVisible()
  await expect(controls(page)).toBeHidden(hidden)
})

test('US1-5: 一時停止中でも、ポインターが操作部の上で止まっていても消える', async ({ page }) => {
  await chooseFiles(page, media('video.mp4'))
  await expectPlaying(page)
  await showControls(page)
  await button(page, labels.pause).click()
  await expectPaused(page)
  await expect(controls(page)).toBeHidden(hidden)
})

test('US1-6: タップすると操作部が現れる', async ({ browserName, newPage }) => {
  test.skip(browserName === 'firefox', 'Playwright の Firefox は、タッチの入力に対応していない')
  const page = await newPage({ hasTouch: true })
  await openApp(page)
  await chooseFiles(page, media('video.mp4'))
  await expectPlaying(page)
  await expect(controls(page)).toBeHidden(hidden)
  await page.touchscreen.tap(400, 300)
  await expect(controls(page)).toBeVisible()
})

test('ファイルを開いていない画面でも同じ操作部を表示し、動かない操作を無効にする', async ({ page }) => {
  await showControls(page)
  await expect(button(page, labels.play)).toBeDisabled()
  await expect(button(page, labels.fullscreen)).toBeDisabled()
  await expect(page.getByRole('slider', { name: labels.seekBar })).toHaveAttribute('aria-disabled', 'true')
  await expect(button(page, labels.mute)).toBeEnabled()
  await expect(button(page, labels.rate)).toBeEnabled()
  await expect(controls(page)).toBeHidden(hidden)
})

test('FR-006: 再生、音量、ミュート、時刻の表示が働く', async ({ page }) => {
  await chooseFiles(page, media('video.mp4'))
  await expectPlaying(page)
  await showControls(page)
  await expect(page.getByTestId('duration')).toHaveText('0:20')
  await expect(page.getByTestId('current-time')).toHaveText(/^0:0[1-5]$/)

  await button(page, labels.pause).click()
  await expectPaused(page)
  await button(page, labels.play).click()
  await expectPlaying(page)

  await button(page, labels.mute).click()
  await expect.poll(async () => (await playback(page))?.muted).toBe(true)
  await button(page, labels.unmute).click()
  await expect.poll(async () => (await playback(page))?.muted).toBe(false)

  const middle = await pointAt(page.getByTestId('volume'), 0.5)
  await page.mouse.click(middle.x, middle.y)
  await expect.poll(async () => (await playback(page))?.volume).toBeCloseTo(0.5, 1)
})

for (const analyzed of [true, false]) {
  test(`US1-2: 長さが記録されていない録画でも、長さを示し、シークできる(音量の解析: ${analyzed})`, async ({
    page,
  }) => {
    await setAnalysis(page, analyzed)
    await chooseFiles(page, media('no-duration.webm'))
    await expectPlaying(page)
    await showControls(page)
    // 最後まで再生すれば、ブラウザも長さを知る。その前に分かることを確かめる。
    await expect(page.getByTestId('duration')).toHaveText('0:12', { timeout: 5000 })
    const middle = await pointAt(seekBar(page), 0.5)
    await page.mouse.click(middle.x, middle.y)
    await expectTime(page, 6)
    await page.keyboard.press('2')
    await expectTime(page, 2.4)
    await expectPlaying(page)
  })
}

test('マウスで押したボタンには、フォーカスを移さない', async ({ page }) => {
  await chooseFiles(page, media('video.mp4'))
  await expectPlaying(page)
  await showControls(page)
  const focused = () => page.evaluate(() => document.activeElement?.tagName)
  await button(page, labels.mute).click()
  expect(await focused()).toBe('BODY')
  await button(page, labels.rate).click()
  await button(page, formatRate(1.5)).click()
  await expect(button(page, formatRate(1.5))).toBeHidden()
  expect(await focused()).toBe('BODY')
})

test('FR-009: 速度の一覧を開いている間は、操作部も一覧も消えない', async ({ page }) => {
  await chooseFiles(page, media('video.mp4'))
  await expectPlaying(page)
  await showControls(page)
  await button(page, labels.rate).click()
  await page.waitForTimeout(4500)
  await expect(controls(page)).toBeVisible()
  await expect(button(page, formatRate(1.5))).toBeVisible()
  await button(page, formatRate(1.5)).click()
  await expect.poll(async () => (await playback(page))?.rate).toBe(1.5)
  await expect(controls(page)).toBeHidden(hidden)
})

/** 操作部が消えるまでの3秒より長く待つ。 */
const outlastControls = (page: Page) => page.waitForTimeout(4500)

test('FR-009: 音量をドラッグしている間は、動かさなくても操作部が消えず、離すと消える', async ({ page }) => {
  await chooseFiles(page, media('video.mp4'))
  await expectPlaying(page)
  await showControls(page)
  const { x, y } = await pointAt(page.getByTestId('volume'), 0.5)
  await page.mouse.move(x, y)
  await page.mouse.down()
  await outlastControls(page)
  await expect(controls(page)).toBeVisible()
  // 音量の部品の外で離しても、終わる。
  await page.mouse.move(x, y - 200)
  await outlastControls(page)
  await expect(controls(page)).toBeVisible()
  await page.mouse.up()
  await expect(controls(page)).toBeHidden(hidden)
})

test('FR-009: 音量のドラッグが取り消されても、操作部は消える', async ({ page }) => {
  await chooseFiles(page, media('video.mp4'))
  await expectPlaying(page)
  await page.evaluate(() => {
    addEventListener('pointerdown', ({ pointerId }) => {
      document.body.dataset.pointer = String(pointerId)
    })
  })
  await showControls(page)
  const { x, y } = await pointAt(page.getByTestId('volume'), 0.5)
  await page.mouse.move(x, y)
  await page.mouse.down()
  await outlastControls(page)
  await expect(controls(page)).toBeVisible()
  await page.getByTestId('volume').evaluate((element) => {
    const pointerId = Number(document.body.dataset.pointer)
    element.dispatchEvent(new PointerEvent('pointercancel', { pointerId, bubbles: true }))
  })
  await expect(controls(page)).toBeHidden(hidden)
  await page.mouse.up()
})

test('FR-009: 指で音量を動かしている間も操作部は消えず、離すと消える', async ({ browserName, newPage }) => {
  test.skip(browserName === 'firefox', 'Playwright の Firefox は、タッチの入力に対応していない')
  const page = await newPage({ hasTouch: true })
  await openApp(page)
  await chooseFiles(page, media('video.mp4'))
  await expectPlaying(page)
  await showControls(page)
  const finger = await createFinger(page, browserName)
  await finger.down(await pointAt(page.getByTestId('volume'), 0.5))
  await outlastControls(page)
  await expect(controls(page)).toBeVisible()
  await finger.up()
  await expect(controls(page)).toBeHidden(hidden)
})

test('FR-008: 標準の全画面 API がなければ、映像だけの全画面に入る', async ({ page }) => {
  await page.addInitScript(() => {
    for (const [target, name] of [
      [Document.prototype, 'fullscreenElement'],
      [Document.prototype, 'exitFullscreen'],
      [Element.prototype, 'requestFullscreen'],
    ] as const) {
      delete (target as unknown as Record<string, unknown>)[name]
    }
    Object.assign(HTMLVideoElement.prototype, {
      webkitEnterFullscreen(this: HTMLVideoElement) {
        document.body.dataset.nativeFullscreen = String(this.isConnected)
      },
    })
  })
  await page.reload()
  expect(await page.evaluate(() => document.fullscreenElement)).toBeUndefined()
  await chooseFiles(page, media('video.mp4'))
  await expectPlaying(page)
  await showControls(page)
  await button(page, labels.fullscreen).click()
  await expect(page.locator('body')).toHaveAttribute('data-native-fullscreen', 'true')
  // 全画面ではないので、Esc は開いているメニューを閉じる。
  await button(page, labels.rate).click()
  await expect(button(page, formatRate(1.5))).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(button(page, formatRate(1.5))).toBeHidden()
})

test('FR-040: 全画面のまま、速度を変えられる', async ({ page }) => {
  await chooseFiles(page, media('video.mp4'))
  await expectPlaying(page)
  await showControls(page)
  await button(page, labels.fullscreen).click()
  await expect.poll(() => isFullscreen(page)).toBe(true)
  await showControls(page)
  await button(page, labels.rate).click()
  await button(page, formatRate(0.5)).click()
  await expect.poll(async () => (await playback(page))?.rate).toBe(0.5)
  expect(await isFullscreen(page)).toBe(true)
  await showControls(page)
  await button(page, labels.exitFullscreen).click()
  await expect.poll(() => isFullscreen(page)).toBe(false)
})

test('FR-001: 再生中に、操作部のボタンから別のファイルを開ける', async ({ page }) => {
  await chooseFiles(page, media('video.mp4'))
  await expectPlaying(page)
  await showControls(page)
  const chooser = page.waitForEvent('filechooser')
  await button(page, labels.openFile).click()
  const picker = await chooser
  expect(picker.isMultiple()).toBe(true)
  await picker.setFiles(media('other.webm'))
  await expect.poll(async () => (await playback(page))?.duration).toBeCloseTo(12, 0)
  await expectPlaying(page)
})

test('FR-033: スマートフォンの幅でも、すべてのボタンが画面の中に収まる', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 })
  await chooseFiles(page, [media('long.webm'), ytdlp('sample.info.json')])
  await showControls(page)
  const bar = controls(page)
  await expect(bar.getByRole('button')).toHaveCount(8)
  for (const target of [...(await bar.getByRole('button').all()), page.getByTestId('duration')]) {
    const box = await target.boundingBox()
    expect(box?.x, await target.innerText()).toBeGreaterThanOrEqual(0)
    expect((box?.x ?? 0) + (box?.width ?? 999)).toBeLessThanOrEqual(360)
    expect((box?.y ?? 0) + (box?.height ?? 999)).toBeLessThanOrEqual(640)
  }
  // 一番端のボタンも、重なりに隠れずに押せる。
  await button(page, labels.settings).click()
  await expect(page.getByText(labels.analyzeLoudness)).toBeVisible()
})
