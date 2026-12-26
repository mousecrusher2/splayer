import type { Locator, Page } from '@playwright/test'
import { setAnalysis } from './loudness-support'
import {
  button,
  chooseFiles,
  controls,
  expect,
  expectPaused,
  expectPlaying,
  expectTime,
  formatSeconds,
  jumpTo,
  keyDescriptions,
  labels,
  media,
  messages,
  notice,
  openApp,
  playback,
  seekBar,
  showControls,
  test,
  textFile,
} from './support'

const settings = (page: Page) =>
  page.evaluate(() => JSON.parse(localStorage.getItem('splayer.settings') ?? '{}'))
const rate = async (page: Page) => (await playback(page))?.rate
const ended = async (page: Page) => (await playback(page))?.ended

/** 長押しと判定されるまで、`Space` を押したままにする。 */
async function holdSpace(page: Page): Promise<void> {
  await page.keyboard.down(' ')
  await expect.poll(() => rate(page)).toBe(2)
}

/** 読み取れない字幕を加えて、通知を出す。`閉じる` は、通知を指すまで支援技術から隠れている。 */
async function showNotice(page: Page): Promise<{ shown: Locator; close: Locator }> {
  const name = '動画.ja.vtt'
  await chooseFiles(page, textFile(name, '字幕ではない'))
  const shown = notice(page, messages.unreadableData(name))
  await expect(shown).toBeVisible()
  return { shown, close: shown.getByRole('button', { name: labels.close, includeHidden: true }) }
}

/** 途中まで進めてから一時停止する。位置を比べるテストの準備。 */
async function pauseNear(page: Page, seconds: number): Promise<number> {
  await jumpTo(page, seconds)
  await page.keyboard.press('k')
  await expectPaused(page)
  return (await playback(page))?.currentTime ?? 0
}

test.beforeEach(async ({ page }) => {
  await openApp(page)
  await setAnalysis(page, false)
})

test.describe('20秒の動画', () => {
  test.beforeEach(async ({ page }) => {
    await chooseFiles(page, media('video.mp4'))
    await expectPlaying(page)
  })

  test('US3-1、US3-8: 何も選択しないまま、Space と k で再生と一時停止を切り替える', async ({ page }) => {
    for (const key of [' ', 'k']) {
      await page.keyboard.press(key)
      await expectPaused(page)
      await page.keyboard.press(key)
      await expectPlaying(page)
    }
  })

  test('US3-6: 矢印は5秒、j と l は10秒動く', async ({ page }) => {
    const start = await pauseNear(page, 8)
    await page.keyboard.press('ArrowRight')
    await expectTime(page, start + 5, 0.05, 0.05)
    await page.keyboard.press('ArrowLeft')
    await expectTime(page, start, 0.05, 0.05)
    await page.keyboard.press('l')
    await expectTime(page, start + 10, 0.05, 0.05)
    await page.keyboard.press('J')
    await expectTime(page, start, 0.05, 0.05)
  })

  test('数字、Home、End で移動し、先頭と末尾を超えない', async ({ page }) => {
    await pauseNear(page, 8)
    const { duration = 0 } = (await playback(page)) ?? {}
    for (const digit of [1, 5, 9, 0]) {
      await page.keyboard.press(`${digit}`)
      await expectTime(page, (duration * digit) / 10, 0.05, 0.05)
    }
    await page.keyboard.press('ArrowLeft')
    await expectTime(page, 0, 0.05)
    await page.keyboard.press('End')
    await expectTime(page, duration, 0.05, 0.05)
    await page.keyboard.press('l')
    await expectTime(page, duration, 0.05, 0.05)
    // FR-042: 一時停止中に末尾へ移動した後は、戻しても一時停止のままになる。
    await page.keyboard.press('ArrowLeft')
    await expectTime(page, duration - 5, 0.05, 0.05)
    await expectPaused(page)
    await page.keyboard.press('Home')
    await expectTime(page, 0, 0.05)
  })

  test('< と > は、速度を1段階ずつ変え、範囲を超えない', async ({ page }) => {
    await page.keyboard.press('>')
    await expect.poll(() => rate(page)).toBe(1.25)
    for (let i = 0; i < 5; i += 1) await page.keyboard.press('>')
    await expect.poll(() => rate(page)).toBe(2)
    for (let i = 0; i < 9; i += 1) await page.keyboard.press('<')
    await expect.poll(() => rate(page)).toBe(0.25)
  })

  test('↑ と ↓ は音量を 5% ずつ変え、m と c は切り替える', async ({ page }) => {
    await page.keyboard.press('ArrowUp')
    expect((await playback(page))?.volume).toBe(1)
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('ArrowDown')
    await expect.poll(async () => (await settings(page)).volume).toBe(0.9)
    expect((await playback(page))?.volume).toBeCloseTo(0.9)
    await page.keyboard.press('ArrowUp')
    await expect.poll(async () => (await settings(page)).volume).toBe(0.95)

    await page.keyboard.press('m')
    await expect.poll(async () => (await playback(page))?.muted).toBe(true)
    await page.keyboard.press('m')
    await expect.poll(async () => (await playback(page))?.muted).toBe(false)
    await page.keyboard.press('c')
    await expect.poll(async () => (await settings(page)).captionsOn).toBe(true)
    await page.keyboard.press('c')
    await expect.poll(async () => (await settings(page)).captionsOn).toBe(false)
  })

  test('f は全画面を切り替え、Esc は全画面を終える', async ({ page }) => {
    const isFullscreen = () => page.evaluate(() => document.fullscreenElement !== null)
    await page.keyboard.press('f')
    await expect.poll(isFullscreen).toBe(true)
    await page.keyboard.press('f')
    await expect.poll(isFullscreen).toBe(false)
    await page.keyboard.press('f')
    await expect.poll(isFullscreen).toBe(true)
    await page.keyboard.press('Escape')
    await expect.poll(isFullscreen).toBe(false)
    await expectPlaying(page)
  })

  test('? でキー操作の一覧を示し、開いたままキー操作ができる', async ({ page }) => {
    await page.keyboard.press('?')
    const help = page.getByTestId('key-help')
    await expect(help).toBeVisible()
    await expect(help).toContainText(keyDescriptions.seek10)
    await page.keyboard.press(' ')
    await expectPaused(page)
    await expect(help).toBeVisible()
    await button(page, labels.close).click()
    await expect(help).toBeHidden()
    await page.keyboard.press(' ')
    await expectPlaying(page)
  })

  test('US3-2: Space を押し続けている間だけ2倍速になり、離しても一時停止しない', async ({ page }) => {
    await holdSpace(page)
    await expectPlaying(page)
    await page.keyboard.up(' ')
    await expect.poll(() => rate(page)).toBe(1)
    await expectPlaying(page)
    expect((await settings(page)).rate).toBe(1)
  })

  test('US3-5: 1.5倍速から長押しすると、離したときに1.5倍速に戻る', async ({ page }) => {
    await page.keyboard.press('>')
    await page.keyboard.press('>')
    await expect.poll(() => rate(page)).toBe(1.5)
    await holdSpace(page)
    await page.keyboard.up(' ')
    await expect.poll(() => rate(page)).toBe(1.5)
    await expectPlaying(page)
  })

  test('FR-022: 一時停止中の長押しは、離すと一時停止に戻る', async ({ page }) => {
    await pauseNear(page, 5)
    await holdSpace(page)
    await expectPlaying(page)
    await page.keyboard.up(' ')
    await expectPaused(page)
    expect(await rate(page)).toBe(1)
  })

  test('ウィンドウがフォーカスを失ったら、長押しを終える', async ({ page }) => {
    await holdSpace(page)
    await page.evaluate(() => window.dispatchEvent(new Event('blur')))
    await expect.poll(() => rate(page)).toBe(1)
    await page.keyboard.up(' ')
    await expectPlaying(page)
  })

  test('長押し中の k と > は、長押しを終えてから効く', async ({ page }) => {
    await holdSpace(page)
    await page.keyboard.press('k')
    await expectPaused(page)
    expect(await rate(page)).toBe(1)
    await page.keyboard.up(' ')
    await expectPaused(page)

    await page.keyboard.press('k')
    await expectPlaying(page)
    await holdSpace(page)
    await page.keyboard.press('>')
    await expect.poll(() => rate(page)).toBe(1.25)
    await page.keyboard.up(' ')
    await expectPlaying(page)
    expect(await rate(page)).toBe(1.25)
  })

  test('FR-042: 長押し中に末尾に達したら、離しても再生を始めない', async ({ page }) => {
    await holdSpace(page)
    await jumpTo(page, -1)
    await expect.poll(() => ended(page)).toBe(true)
    await page.keyboard.up(' ')
    await expect.poll(() => rate(page)).toBe(1)
    await page.waitForTimeout(500)
    expect(await ended(page)).toBe(true)
  })

  test('長押し中に別のファイルへ切り替わったら、離しても新しい動画に影響しない', async ({ page }) => {
    await holdSpace(page)
    await chooseFiles(page, media('other.webm'))
    await expect.poll(async () => (await playback(page))?.duration).toBeLessThan(15)
    await expectPlaying(page)
    expect(await rate(page)).toBe(1)
    await page.keyboard.up(' ')
    await expectPlaying(page)
    expect(await rate(page)).toBe(1)
  })

  test('FR-022: 切り替え前に始めた Space の長押しを離しても、新しい動画の長押しは続く', async ({ page }) => {
    await holdSpace(page)
    await chooseFiles(page, media('other.webm'))
    await expect.poll(async () => (await playback(page))?.duration).toBeLessThan(15)
    await expectPlaying(page)
    expect(await rate(page)).toBe(1)
    await page.mouse.move(640, 240)
    await page.mouse.down()
    await expect.poll(() => rate(page)).toBe(2)
    await page.keyboard.up(' ')
    await page.waitForTimeout(300)
    expect(await rate(page)).toBe(2)
    await expectPlaying(page)
    await page.mouse.up()
    await expect.poll(() => rate(page)).toBe(1)
    await expectPlaying(page)
  })

  test('FR-042、US1-14: 末尾で止まった後、→ と End では動かず、← では再開する', async ({ page }) => {
    await jumpTo(page, -1)
    await expect.poll(() => ended(page)).toBe(true)
    for (const key of ['ArrowRight', 'End']) {
      await page.keyboard.press(key)
      await page.waitForTimeout(400)
      expect(await playback(page)).toMatchObject({ paused: true })
      expect((await playback(page))?.currentTime).toBeGreaterThan(19)
    }
    // 末尾では、長押しも効かない。
    await page.keyboard.down(' ')
    await page.waitForTimeout(700)
    expect(await playback(page)).toMatchObject({ rate: 1, paused: true })
    await page.keyboard.up(' ')
    await page.waitForTimeout(300)
    expect(await playback(page)).toMatchObject({ paused: true })

    await page.keyboard.press('ArrowLeft')
    await expectPlaying(page)
    await expectTime(page, 15, 3)
  })

  test('FR-042: 末尾で止まった後の再生の操作は、先頭から始める', async ({ page }) => {
    await jumpTo(page, -1)
    await expect.poll(() => ended(page)).toBe(true)
    await page.keyboard.press(' ')
    await expectPlaying(page)
    await expectTime(page, 0, 3)
  })

  test('FR-020: シークバーや音量にフォーカスがあっても、表のとおりに動く', async ({ page }) => {
    const start = await pauseNear(page, 8)
    await showControls(page)
    await seekBar(page).focus()
    await page.keyboard.press('ArrowRight')
    await expectTime(page, start + 5, 0.05, 0.05)
    await page.getByRole('slider', { name: labels.volume }).focus()
    await page.keyboard.press('ArrowLeft')
    await expectTime(page, start, 0.05, 0.05)
    expect((await playback(page))?.volume).toBe(1)
  })

  test('Tab キーで選んだボタンでは、Space がそのボタンを押す', async ({ page }) => {
    await showControls(page)
    const mute = button(page, labels.mute)
    for (let i = 0; i < 12; i += 1) {
      await page.keyboard.press('Tab')
      if (await mute.evaluate((element) => element === document.activeElement)) break
    }
    await expect(mute).toBeFocused()
    await page.keyboard.press(' ')
    await expect.poll(async () => (await playback(page))?.muted).toBe(true)
    await expectPlaying(page)
    // 長押しでも、2倍速にしない。
    await page.keyboard.down(' ')
    await page.waitForTimeout(700)
    expect(await rate(page)).toBe(1)
    await page.keyboard.up(' ')
    await expect.poll(async () => (await playback(page))?.muted).toBe(false)
    await expectPlaying(page)
  })

  test('マウスで押したボタンにはフォーカスが移らず、Space は再生を切り替える', async ({ page }) => {
    await showControls(page)
    await button(page, labels.mute).click()
    await expect.poll(async () => (await playback(page))?.muted).toBe(true)
    await page.keyboard.press(' ')
    await expectPaused(page)
    expect((await playback(page))?.muted).toBe(true)
  })

  test('FR-020: 通知の「閉じる」をマウスで押してもフォーカスが移らず、外で離した後の Space は再生を切り替える', async ({
    page,
  }) => {
    const { shown, close } = await showNotice(page)
    await close.hover()
    await page.mouse.down()
    await expect(close).not.toBeFocused()
    await page.mouse.move(640, 240)
    await page.mouse.up()
    await expectPlaying(page)
    await page.keyboard.press(' ')
    await expectPaused(page)
    await expect(shown).toBeVisible()

    await close.click()
    await expect(shown).toHaveCount(0)
    await expectPaused(page)
    await page.keyboard.press(' ')
    await expectPlaying(page)
  })

  test('FR-020: 通知の「閉じる」を Tab キーで選ぶと、Space で閉じる', async ({ page }) => {
    const { shown, close } = await showNotice(page)
    for (let i = 0; i < 20; i += 1) {
      await page.keyboard.press('Tab')
      if (await close.evaluate((element) => element === document.activeElement)) break
    }
    await expect(close).toBeFocused()
    await page.keyboard.press(' ')
    await expect(shown).toHaveCount(0)
    await expectPlaying(page)
  })

  test('FR-020: 設定画面の中にフォーカスがある間は、部品とブラウザに任せる', async ({ page }) => {
    await showControls(page)
    await button(page, labels.settings).click()
    const checkbox = page.getByRole('checkbox', { name: labels.analyzeLoudness })
    await checkbox.focus()
    await page.keyboard.press(' ')
    await expect(checkbox).toBeChecked()
    await page.keyboard.press('k')
    await page.keyboard.press('m')
    await expectPlaying(page)
    expect((await playback(page))?.muted).toBe(false)
    await page.keyboard.press('Escape')
    await expect(checkbox).toBeHidden()
    await page.keyboard.press('k')
    await expectPaused(page)
  })

  test('US3-12: ダブルタップの秒数を変えて閉じた後は、数字と矢印がその値を変えない', async ({ page }) => {
    await showControls(page)
    await button(page, labels.settings).click()
    await button(page, labels.increaseSeconds).click()
    await button(page, labels.increaseSeconds).click()
    await expect(page.getByText(formatSeconds(12))).toBeVisible()
    await button(page, labels.settings).click()
    await expect(page.getByText(formatSeconds(12))).toBeHidden()
    const { duration = 0 } = (await playback(page)) ?? {}
    await page.keyboard.press('k')
    await page.keyboard.press('5')
    await expectTime(page, duration / 2, 0.05, 0.05)
    await page.keyboard.press('ArrowDown')
    await expect.poll(async () => (await settings(page)).volume).toBe(0.95)
    expect((await settings(page)).doubleTapSeconds).toBe(12)
  })
})

test('FR-019: 開いていないときは、音量などの変更だけが動く', async ({ page }) => {
  for (const key of ['k', ' ', 'ArrowLeft', '5', ',', 'f']) await page.keyboard.press(key)
  expect(await page.evaluate(() => document.fullscreenElement)).toBeNull()
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('>')
  await expect.poll(() => settings(page)).toMatchObject({ volume: 0.95, rate: 1.25 })
  await page.keyboard.press('?')
  await expect(page.getByTestId('key-help')).toBeVisible()
})

test('US2-13: 解析中の Space の長押しは効かず、再生開始後に離しても一時停止しない', async ({ page }) => {
  test.slow()
  await setAnalysis(page, true)
  await chooseFiles(page, media('long.webm'))
  await expect(page.getByTestId('analysis-progress')).toBeVisible()
  await page.keyboard.down(' ')
  await page.waitForTimeout(700)
  expect(await playback(page)).toMatchObject({ currentTime: 0, paused: true, rate: 1 })
  await page.keyboard.up(' ')
  for (const key of ['k', 'ArrowRight', '5', '.']) await page.keyboard.press(key)
  expect(await playback(page)).toMatchObject({ currentTime: 0, paused: true })

  await page.keyboard.down(' ')
  await expect(page.getByTestId('analysis-progress')).toBeHidden({ timeout: 60_000 })
  await expectPlaying(page)
  expect(await rate(page)).toBe(1)
  await page.keyboard.up(' ')
  await expectPlaying(page)
  await expectTime(page, 0, 4)
  await expect(controls(page)).toBeAttached()
})
