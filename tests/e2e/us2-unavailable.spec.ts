import type { Page } from '@playwright/test'
import { observePlayback, setAnalysis, workerRequests } from './loudness-support'
import {
  button,
  chooseFiles,
  expect,
  expectPlaying,
  labels,
  media,
  messages,
  notice,
  openApp,
  playback,
  showControls,
  test,
} from './support'

/** 通知が自動で消えるまで待つ時間。 */
const dismissed = { timeout: 15_000 }

/**
 * 埋め込んだ Worker のコードの先頭に、どの形式にも対応していないと答える処理を差し込む。Firefox には、再生できて
 * 復号できない形式が、試した範囲になかったため(research.md の R2 と R5)。
 */
async function rejectEveryCodec(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const NativeBlob = window.Blob
    window.Blob = class extends NativeBlob {
      constructor(parts?: BlobPart[], options?: BlobPropertyBag) {
        const isScript = options?.type?.includes('javascript') ?? false
        const patch = 'AudioDecoder.isConfigSupported = async (config) => ({ supported: false, config });\n'
        super(isScript ? [patch, ...(parts ?? [])] : parts, options)
      }
    }
  })
}

test.beforeEach(async ({ page }) => observePlayback(page))

async function expectUncorrected(page: Page, message: string): Promise<void> {
  await expect(notice(page, message)).toBeVisible()
  await expectPlaying(page)
  expect((await playback(page))?.volume).toBe(1)
  await expect(page.getByTestId('notice')).toHaveCount(1)
}

test('US2-9: 解析できない形式では、形式と補正されないことを伝えて再生する', async ({ page }) => {
  await rejectEveryCodec(page)
  await openApp(page)
  await chooseFiles(page, media('loud.mp4'))
  await expectUncorrected(page, messages.unsupportedCodec('aac'))
  expect(await workerRequests(page)).toEqual(['inspect', 'analyze'])
  await expect(page.getByTestId('notice')).toHaveCount(0, dismissed)
  await expectPlaying(page)
})

test('US2-12: 表にない周波数では、周波数も伝える', async ({ page }) => {
  await openApp(page)
  await chooseFiles(page, media('rate-37800.flac'))
  const message = messages.unsupportedSampleRate('flac', 37800)
  expect(message).toContain('37.8 kHz')
  await expectUncorrected(page, message)
})

test('FR-010: 表にないチャンネル数では、チャンネル数も伝える', async ({ page }) => {
  await openApp(page)
  await chooseFiles(page, media('surround-7.1.flac'))
  const message = messages.unsupportedChannels('flac', 8)
  expect(message).toContain('8チャンネル')
  await expectUncorrected(page, message)
})

test('FR-015: 音声を見つけられなくても、鳴っていれば補正されないことを伝える', async ({ page }) => {
  await openApp(page)
  await chooseFiles(page, media('loud-flac.ogg'))
  await expectUncorrected(page, messages.unsupportedCodec('ogg'))
  expect(await workerRequests(page)).toEqual(['inspect'])
})

test('FR-015: 通知は全画面でも見え、自動で消える', async ({ page }) => {
  await openApp(page)
  await chooseFiles(page, media('video.mp4'))
  await expectPlaying(page)
  await showControls(page)
  await button(page, labels.fullscreen).click()
  await expect.poll(() => page.evaluate(() => document.fullscreenElement !== null)).toBe(true)
  await page.getByTestId('file-input').first().setInputFiles(media('rate-37800.flac'))
  const shown = notice(page, messages.unsupportedSampleRate('flac', 37800))
  await expect(shown).toBeVisible()
  // ほかのものに隠れず、画面の一番上に描かれている。
  const onTop = await shown.evaluate((element) => {
    const { x, y, width, height } = element.getBoundingClientRect()
    return element.contains(document.elementFromPoint(x + width / 2, y + height / 2))
  })
  expect(onTop).toBe(true)
  expect(await page.evaluate(() => document.fullscreenElement !== null)).toBe(true)
  await expect(shown).toBeHidden(dismissed)
})

test('FR-015: ウィンドウがフォーカスを失っている間も、通知は自動で消える', async ({ page }) => {
  await openApp(page)
  await chooseFiles(page, media('rate-37800.flac'))
  const shown = notice(page, messages.unsupportedSampleRate('flac', 37800))
  await expect(shown).toBeVisible()
  await page.evaluate(() => window.dispatchEvent(new FocusEvent('blur')))
  await expect(shown).toBeHidden(dismissed)
})

test('FR-015: ポインターが通知の上で止まっている間も、通知は自動で消える', async ({ page }) => {
  await openApp(page)
  await chooseFiles(page, media('rate-37800.flac'))
  const shown = notice(page, messages.unsupportedSampleRate('flac', 37800))
  await shown.hover()
  await expect(shown).toBeHidden(dismissed)
})

test('FR-015: オプトアウト中は、補正されないことの通知を出さない', async ({ page }) => {
  await rejectEveryCodec(page)
  await openApp(page)
  await setAnalysis(page, false)
  for (const name of ['loud.mp4', 'rate-37800.flac', 'surround-7.1.flac', 'loud-flac.ogg']) {
    await chooseFiles(page, media(name))
    await expectPlaying(page)
    expect((await playback(page))?.volume).toBe(1)
  }
  await expect(page.getByTestId('notice')).toHaveCount(0)
})
