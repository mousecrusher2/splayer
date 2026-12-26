import type { Page } from '@playwright/test'
import { subtitle } from './captions-support'
import { setAnalysis } from './loudness-support'
import { expectColor } from './pixels'
import {
  button,
  chooseFiles,
  expect,
  expectPaused,
  expectPlaying,
  holdReads,
  jumpTo,
  labels,
  media,
  messages,
  notice,
  openApp,
  playback,
  releaseRead,
  showControls,
  test,
  ytdlp,
} from './support'

const image = (name: string) => ytdlp(`thumbnails/${name}`)
const thumbnail = (page: Page) => page.getByTestId('thumbnail')
/** 進み具合や操作部に重ならない位置。 */
const clear = [0.5, 0.15] as const
const green = '#00ff00'
const blue = '#0000ff'

test.beforeEach(async ({ page }) => openApp(page))

test('US7-1: 再生が始まるのを待つ間だけサムネイルが出て、始まると映像に変わる', async ({ page }) => {
  // 字幕の読み込みを止めて、待っている状態を保つ。
  await holdReads(page, ['動画.en.vtt'])
  await page.reload()
  await chooseFiles(page, [media('loud.mp4'), subtitle('動画.en.vtt'), image('medium.webp')])
  await expectColor(page, page.getByTestId('player'), green, clear)
  // 後から加えたサムネイルも、解像度が高ければ使う。
  await chooseFiles(page, image('large.png'))
  await expectColor(page, page.getByTestId('player'), blue, clear)
  await expectPaused(page)
  await releaseRead(page, '動画.en.vtt')
  await expectPlaying(page)
  await expect(thumbnail(page)).toHaveCount(0)
})

test('US7-1: 音声の解析中は、サムネイルの上に進み具合が出る', async ({ page }) => {
  await chooseFiles(page, [media('long.webm'), image('medium.webp')])
  await expectColor(page, page.getByTestId('player'), green, clear)
  await expect(page.getByTestId('analysis-progress')).toBeVisible()
})

test('US7-1: 音声ファイルでは、再生中も、一時停止中も、最後まで再生した後もサムネイルが出る', async ({
  page,
}) => {
  await setAnalysis(page, false)
  await chooseFiles(page, [media('audio.m4a'), image('medium.webp')])
  await expectPlaying(page)
  await expectColor(page, page.getByTestId('player'), green, clear)
  // サムネイルの上でも、クリックで操作できる。
  await page.mouse.click(640, 200)
  await expectPaused(page)
  await expectColor(page, page.getByTestId('player'), green, clear)
  await page.keyboard.press('k')
  await jumpTo(page, -0.5)
  await expect.poll(async () => (await playback(page))?.ended).toBe(true)
  await expectColor(page, page.getByTestId('player'), green, clear)
})

for (const names of [
  ['small.jpg', 'large.png', 'medium.webp'],
  ['large.png', 'medium.webp', 'small.jpg'],
]) {
  test(`FR-024: ${names.join('、')} の順に指定しても、解像度の最も高いものを使う`, async ({ page }) => {
    await setAnalysis(page, false)
    await chooseFiles(page, [media('audio.m4a'), ...names.map(image)])
    await expectPlaying(page)
    await expectColor(page, page.getByTestId('player'), blue, clear)
    await page.waitForTimeout(300)
    await expectColor(page, page.getByTestId('player'), blue, clear)
  })
}

test('jpg の画像も表示する', async ({ page }) => {
  await setAnalysis(page, false)
  await chooseFiles(page, [media('audio.m4a'), image('small.jpg')])
  await expectPlaying(page)
  await expect(thumbnail(page)).toBeVisible()
  const size = await thumbnail(page).evaluate((element: HTMLImageElement) => element.naturalWidth)
  expect(size).toBe(160)
})

test('映像のある動画の再生中には出さない', async ({ page }) => {
  await setAnalysis(page, false)
  await chooseFiles(page, [media('video.mp4'), image('large.png')])
  await expectPlaying(page)
  await expect(thumbnail(page)).toHaveCount(0)
  await page.keyboard.press('k')
  await expectPaused(page)
  await expect(thumbnail(page)).toHaveCount(0)
})

test('FR-027: 壊れた画像は通知し、ほかの画像を使う', async ({ page }) => {
  await setAnalysis(page, false)
  await chooseFiles(page, [media('audio.m4a'), image('broken.jpg'), image('medium.webp')])
  await expectPlaying(page)
  await expect(notice(page, messages.unreadableData('broken.jpg'))).toBeVisible()
  await expectColor(page, page.getByTestId('player'), green, clear)
})

test('FR-028: 別のファイルに切り替えると、以前のサムネイルは出ない', async ({ page }) => {
  await setAnalysis(page, false)
  await chooseFiles(page, [media('audio.m4a'), image('medium.webp')])
  await expectPlaying(page)
  await expect(thumbnail(page)).toBeVisible()
  const before = (await playback(page))?.duration
  await chooseFiles(page, media('rate-37800.flac'))
  await expect.poll(async () => (await playback(page))?.duration).not.toBe(before)
  await expectPlaying(page)
  await expect(thumbnail(page)).toHaveCount(0)
})

test('US7-2、FR-025: .info.json のうち、heatmap とチャプター以外の項目は画面に出ない', async ({ page }) => {
  await setAnalysis(page, false)
  await chooseFiles(page, [media('video.mp4'), ytdlp('sample.info.json'), image('large.png')])
  await expectPlaying(page)
  await showControls(page)
  await expect(page.getByTestId('heatmap')).toBeVisible()
  for (const label of [labels.chapters, labels.captions, labels.rate, labels.settings]) {
    await button(page, label).click()
    await expect(page.getByRole('dialog', { name: label })).toBeVisible()
    // 見えている文だけでなく、属性やタイトルにも出ない。
    const html = await page.evaluate(() => `${document.title}${document.documentElement.outerHTML}`)
    for (const hidden of ['表示しない項目', 'example.invalid', 'hidden-', '987654321', '87654321']) {
      expect(html).not.toContain(hidden)
    }
    await button(page, label).click()
  }
})
