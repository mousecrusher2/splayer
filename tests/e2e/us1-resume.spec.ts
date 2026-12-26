import type { Page } from '@playwright/test'
import { formatRate } from '../../src/components/messages'
import {
  button,
  chooseFiles,
  expect,
  expectPaused,
  expectPlaying,
  expectTime,
  type Files,
  type FileVariation,
  jumpTo,
  labels,
  media,
  openApp,
  playback,
  pointAt,
  rejectFirstPlay,
  showControls,
  test,
  writeVariation,
} from './support'

test.beforeEach(async ({ page }) => openApp(page))

/** `seconds` で一時停止し、その位置が保存されるのを待つ。 */
async function playUntil(page: Page, files: Files, seconds: number): Promise<void> {
  await chooseFiles(page, files)
  await expectPlaying(page)
  await jumpTo(page, seconds)
  await expectTime(page, seconds)
  await showControls(page)
  await button(page, labels.pause).click()
  await expectPaused(page)
}

test('US1-9: 音量、ミュート、速度、字幕の表示を引き継ぎ、ファイルは開かれていない', async ({ page }) => {
  await chooseFiles(page, media('video.mp4'))
  await expectPlaying(page)
  await showControls(page)
  const volume = await pointAt(page.getByTestId('volume'), 0.3)
  await page.mouse.click(volume.x, volume.y)
  await button(page, labels.mute).click()
  await button(page, labels.rate).click()
  await button(page, formatRate(1.25)).click()
  await page.keyboard.press('c')
  const before = await playback(page)
  expect(before).toMatchObject({ muted: true, rate: 1.25 })

  await page.reload()
  await expect(page.getByText(labels.empty)).toBeVisible()
  await expect(page.locator('video')).toHaveCount(0)
  await showControls(page)
  await button(page, labels.captions).click()
  await expect(button(page, labels.captionsOff)).toHaveAttribute('aria-pressed', 'false')
  await button(page, labels.captions).click()
  await chooseFiles(page, media('video.mp4'))
  await expectPlaying(page)
  expect(await playback(page)).toMatchObject({ muted: true, rate: 1.25, volume: before?.volume })
})

test('US1-10: 同じファイルをもう一度指定すると、保存した位置から再生される', async ({ page }) => {
  await playUntil(page, media('video.mp4'), 12)
  await page.reload()
  await chooseFiles(page, media('video.mp4'))
  await expectPlaying(page)
  await expectTime(page, 12, 3)
})

test('最後まで再生したファイルは、次は先頭から始まる', async ({ page }) => {
  await playUntil(page, media('short.mp4'), 1.5)
  await button(page, labels.play).click()
  await expect.poll(async () => (await playback(page))?.ended).toBe(true)
  await page.reload()
  await chooseFiles(page, media('short.mp4'))
  await expect.poll(async () => (await playback(page))?.currentTime ?? 9).toBeLessThan(1)
  await expectPlaying(page)
})

const variations: [string, FileVariation, boolean][] = [
  ['名前', { name: 'other.mp4' }, false],
  ['大きさ', { extraBytes: 1 }, false],
  ['更新日時', { modified: new Date(1_760_000_001_000) }, false],
  ['照合する範囲の中身', { edit: 'matched' }, false],
  ['照合する範囲の外の中身', { edit: 'unmatched' }, true],
]

for (const [label, variation, resumes] of variations) {
  test(`FR-037: ${label}だけが違うファイルでは、位置を${resumes ? '使う' : '使わない'}`, async ({
    page,
  }, testInfo) => {
    const directory = testInfo.outputPath()
    const source = media('video.mp4')
    await playUntil(page, await writeVariation(directory, source), 12)
    await page.reload()
    await chooseFiles(page, await writeVariation(directory, source, variation))
    await expectPlaying(page)
    await expectTime(page, resumes ? 12 : 0, 3)
  })
}

test('US1-12: 自動再生が拒否されても、ボタン1回で同じ位置と音量から始まる', async ({ page }) => {
  await playUntil(page, media('video.mp4'), 12)
  const volume = await pointAt(page.getByTestId('volume'), 0.5)
  await page.mouse.click(volume.x, volume.y)
  const before = await playback(page)

  await rejectFirstPlay(page)
  await page.reload()
  await chooseFiles(page, media('video.mp4'))
  const start = page.getByTestId('start-button')
  await expect(start).toBeVisible()
  await expectPaused(page)
  await expectTime(page, 12)
  await start.click()
  await expectPlaying(page)
  await expectTime(page, 12, 3)
  expect((await playback(page))?.volume).toBe(before?.volume)
  await expect(start).toBeHidden()
})
