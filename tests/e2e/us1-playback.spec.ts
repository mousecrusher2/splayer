import {
  button,
  chooseFiles,
  chooseHeldMedia,
  controls,
  dropFiles,
  expect,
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
  seekBar,
  settleMedia,
  showControls,
  test,
  textFile,
} from './support'

test.beforeEach(async ({ page }) => openApp(page))

test('US1-1: ファイル選択で選ぶと、ほかの操作なしで再生される', async ({ page }) => {
  await expect(page.getByText(labels.empty)).toBeVisible()
  await chooseFiles(page, media('video.mp4'))
  await expectPlaying(page)
  await expect(page.getByText(labels.empty)).toBeHidden()
})

test('US1-1: ドロップすると、ほかの操作なしで再生される', async ({ page }) => {
  await dropFiles(page, media('other.webm'))
  await expectPlaying(page)
})

test('音声だけのファイルも再生される', async ({ page }) => {
  await chooseFiles(page, media('audio.m4a'))
  await expectPlaying(page)
})

test('US1-2: シークバーのクリックとドラッグで、その位置から再生される', async ({ page }) => {
  await chooseFiles(page, media('video.mp4'))
  await expectPlaying(page)
  await showControls(page)
  const half = await pointAt(seekBar(page), 0.5)
  await page.mouse.click(half.x, half.y)
  await expectTime(page, 10)
  await expectPlaying(page)

  const start = await pointAt(seekBar(page), 0.6)
  const end = await pointAt(seekBar(page), 0.25)
  await page.mouse.move(start.x, start.y)
  await page.mouse.down()
  await page.mouse.move(end.x, end.y, { steps: 5 })
  await page.mouse.up()
  await expectTime(page, 5)
  await expectPlaying(page)
})

test('US1-7: 再生中に別のファイルを指定すると、切り替わる', async ({ page }) => {
  await chooseFiles(page, media('video.mp4'))
  await expectPlaying(page)
  await chooseFiles(page, media('other.webm'))
  await expect.poll(async () => (await playback(page))?.duration).toBeCloseTo(12, 0)
  await expectPlaying(page)
  await expect(page.locator('video')).toHaveCount(1)
})

test('US1-7、FR-005: 再生できると分かるまで元の再生を続け、分かった時点で切り替える', async ({ page }) => {
  await holdMedia(page)
  await page.reload()
  await chooseFiles(page, media('video.mp4'))
  await expectPlaying(page)
  await chooseHeldMedia(page, media('other.webm'))
  await page.waitForTimeout(3500)
  expect((await playback(page))?.duration).toBeCloseTo(20, 0)
  await expectPlaying(page)
  await settleMedia(page, 'loadeddata')
  await expect.poll(async () => (await playback(page))?.duration).toBeCloseTo(12, 0)
  await expectPlaying(page)
  await expect(page.getByTestId('notice')).toHaveCount(0)
})

test('US1-7: 切り替え前に始めたシークバーのドラッグは、新しい動画のシークにならない', async ({ page }) => {
  await chooseFiles(page, media('video.mp4'))
  await expectPlaying(page)
  await showControls(page)
  const start = await pointAt(seekBar(page), 0.5)
  const end = await pointAt(seekBar(page), 0.9)
  await page.mouse.move(start.x, start.y)
  await page.mouse.down()
  await expectTime(page, 10)
  await chooseFiles(page, media('other.webm'))
  await expect.poll(async () => (await playback(page))?.duration).toBeCloseTo(12, 0)
  await expectPlaying(page)
  await page.mouse.move(end.x, end.y, { steps: 3 })
  await page.mouse.up()
  await page.waitForTimeout(300)
  await expectTime(page, 0, 5)
  // 押し直せばシークする。
  await page.mouse.click(end.x, end.y)
  await expectTime(page, 10.8, 1)
})

for (const name of ['broken.mp4', 'alac.m4a']) {
  test(`US1-8: 再生できない ${name} では、伝えたうえで別のファイルを指定できる`, async ({ page }) => {
    await chooseFiles(page, media(name))
    await expect(notice(page, messages.unplayableMedia(name))).toBeVisible()
    await expect(page.getByText(labels.empty)).toBeVisible()
    await chooseFiles(page, media('video.mp4'))
    await expectPlaying(page)
  })
}

test('再生中に再生できないファイルを指定しても、元の再生が続く', async ({ page }) => {
  await chooseFiles(page, media('video.mp4'))
  await expectPlaying(page)
  await page.evaluate(() => {
    const video = document.querySelector('video')
    video?.addEventListener('pause', () => document.body.setAttribute('data-paused', ''))
  })
  await dropFiles(page, media('broken.mp4'))
  await expect(notice(page, messages.unplayableMedia('broken.mp4'))).toBeVisible()
  await expectPlaying(page)
  expect((await playback(page))?.duration).toBeCloseTo(20, 0)
  await expect(page.locator('body')).not.toHaveAttribute('data-paused')
})

test('US1-11: 末尾で止まった後に再生すると、先頭から再生される', async ({ page }) => {
  await chooseFiles(page, media('short.mp4'))
  await expectPlaying(page)
  await expect.poll(async () => (await playback(page))?.ended).toBe(true)
  await showControls(page)
  await button(page, labels.play).click()
  await expectTime(page, 0)
  await expectPlaying(page)
})

test('US1-14: 末尾で止まった後にシークバーで戻すと、再生が再開する', async ({ page }) => {
  await chooseFiles(page, media('video.mp4'))
  await expectPlaying(page)
  await jumpTo(page, -0.5)
  await expect.poll(async () => (await playback(page))?.ended).toBe(true)
  await showControls(page)
  const target = await pointAt(seekBar(page), 0.5)
  await page.mouse.click(target.x, target.y)
  await expectTime(page, 10)
  await expectPlaying(page)
})

test('複数の動画を指定すると、1本分だけ指定するよう伝える', async ({ page }) => {
  await chooseFiles(page, [media('video.mp4'), media('other.webm')])
  await expect(notice(page, messages.multipleMedia)).toBeVisible()
  await expect(page.getByText(labels.empty)).toBeVisible()
})

test('メディアを開かずにデータだけを指定すると、メディアが必要だと伝える', async ({ page }) => {
  await chooseFiles(page, textFile('動画.ja.vtt', 'WEBVTT\n'))
  await expect(notice(page, messages.noMedia)).toBeVisible()
})

test('対象外のファイルは、通知せずに無視する', async ({ page }) => {
  await chooseFiles(page, [textFile('動画.description', '説明'), textFile('動画.live_chat.json', '{}')])
  await page.waitForTimeout(500)
  await expect(page.getByTestId('notice')).toHaveCount(0)
  await dropFiles(page, media('video.mp4'))
  await expectPlaying(page)
  await chooseFiles(page, textFile('動画.description', '説明'))
  await page.waitForTimeout(500)
  await expect(page.getByTestId('notice')).toHaveCount(0)
  await expectPlaying(page)
})

const failPlayback = () => document.querySelector('video')?.dispatchEvent(new Event('error'))

test('再生の途中でエラーが起きると、伝えたうえでファイルを開いていない状態に戻る', async ({ page }) => {
  await chooseFiles(page, media('video.mp4'))
  await expectPlaying(page)
  await page.evaluate(failPlayback)
  await expect(notice(page, messages.playbackFailed('video.mp4'))).toBeVisible()
  await expect(page.getByText(labels.empty)).toBeVisible()
  await expect(page.locator('video')).toHaveCount(0)
  await chooseFiles(page, media('video.mp4'))
  await expectPlaying(page)
})

test('全画面で途中のエラーが起きた後も、ボタンで全画面を終えられる', async ({ page }) => {
  await chooseFiles(page, media('video.mp4'))
  await expectPlaying(page)
  await showControls(page)
  await button(page, labels.fullscreen).click()
  await expect.poll(() => page.evaluate(() => document.fullscreenElement !== null)).toBe(true)
  await page.evaluate(failPlayback)
  await expect(notice(page, messages.playbackFailed('video.mp4'))).toBeVisible()
  await showControls(page)
  await expect(controls(page)).toBeVisible()
  await button(page, labels.exitFullscreen).click()
  await expect.poll(() => page.evaluate(() => document.fullscreenElement !== null)).toBe(false)
  await showControls(page)
  await expect(button(page, labels.fullscreen)).toBeDisabled()
})
