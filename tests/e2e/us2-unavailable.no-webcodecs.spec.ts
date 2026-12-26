import type { Page } from '@playwright/test'
import { observePlayback, setAnalysis } from './loudness-support'
import {
  chooseFiles,
  expect,
  expectPlaying,
  media,
  messages,
  notice,
  openApp,
  playback,
  test,
} from './support'

test.beforeEach(async ({ page }) => {
  await observePlayback(page)
  await openApp(page)
})

/** 進み具合の表示が一度でも出たら記録する。 */
async function watchProgress(page: Page): Promise<() => Promise<boolean>> {
  await page.evaluate(() => {
    new MutationObserver(() => {
      if (document.querySelector('[data-testid="analysis-progress"]'))
        document.body.dataset.progress = 'shown'
    }).observe(document.body, { childList: true, subtree: true })
  })
  return () => page.evaluate(() => document.body.dataset.progress === 'shown')
}

test('Worker で AudioDecoder が使えない', async ({ page }) => {
  const type = await page.evaluate(async () => {
    const url = URL.createObjectURL(
      new Blob(['postMessage(typeof AudioDecoder)'], { type: 'text/javascript' }),
    )
    const worker = new Worker(url)
    return new Promise((resolve) => {
      worker.onmessage = ({ data }) => resolve(data)
    })
  })
  expect(type).toBe('undefined')
})

test('US2-11、SC-011: 補正されないことを伝え、待たずに元の音量で再生する', async ({ page }) => {
  const progressShown = await watchProgress(page)
  await chooseFiles(page, media('loud.mp4'))
  await expect(notice(page, messages.unavailableWebCodecs)).toBeVisible()
  await expectPlaying(page)
  expect((await playback(page))?.volume).toBe(1)
  await expect(page.getByTestId('notice')).toHaveCount(1)
  expect(await progressShown()).toBe(false)
})

test('オプトアウト中と、音声のないファイルでは通知しない', async ({ page }) => {
  await chooseFiles(page, media('no-audio.mp4'))
  await expectPlaying(page)
  await expect(page.getByTestId('notice')).toHaveCount(0)
  await setAnalysis(page, false)
  await chooseFiles(page, media('loud.mp4'))
  await expectPlaying(page)
  await expect(page.getByTestId('notice')).toHaveCount(0)
})

test('AC-3 だけの MP4 では、音声が再生されないことだけを伝える', async ({ page }) => {
  await chooseFiles(page, media('ac3-only.mp4'))
  await expect(notice(page, messages.unplayableAudio('ac3'))).toBeVisible()
  await expectPlaying(page)
  await expect(page.getByTestId('notice')).toHaveCount(1)
})
