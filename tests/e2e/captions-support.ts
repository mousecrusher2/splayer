import type { Locator, Page } from '@playwright/test'
import { button, expect, expectPaused, jumpTo, labels, showControls, ytdlp } from './support'

export const subtitle = (name: string): string => ytdlp(`subtitles/${name}`)
export const captions = (page: Page): Locator => page.getByTestId('captions')
export const captionList = (page: Page): Locator => page.getByRole('dialog', { name: labels.captions })

/** 表示中の字幕の行。上から順に並べる。 */
export const shownCaptions = (page: Page): Promise<string[]> => captions(page).locator('p').allInnerTexts()

export const expectCaptions = (page: Page, ...lines: string[]): Promise<void> =>
  expect.poll(() => shownCaptions(page)).toEqual(lines)

export async function openCaptionList(page: Page): Promise<Locator> {
  await showControls(page)
  await button(page, labels.captions).click()
  const list = captionList(page)
  await expect(list).toBeVisible()
  return list
}

/** 一覧から字幕を選ぶ。`name` は表示名とする。 */
export async function chooseCaptions(page: Page, name: string): Promise<void> {
  const list = await openCaptionList(page)
  await list.getByRole('button', { name, exact: true }).click()
  await expect(list).toBeHidden()
}

export const savedSettings = (page: Page): Promise<{ captionsOn?: boolean; captionLang?: string | null }> =>
  page.evaluate(() => JSON.parse(localStorage.getItem('splayer.settings') ?? '{}'))

/** `seconds` へ移動して一時停止する。 */
export async function pauseAt(page: Page, seconds: number): Promise<void> {
  await jumpTo(page, seconds)
  await page.keyboard.press('k')
  await expectPaused(page)
}
