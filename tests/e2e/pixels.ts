import type { Locator, Page } from '@playwright/test'
import { expect } from './support'

/** 要素の中央に実際に見えている色(`#rrggbb`)。 */
export async function shownColor(page: Page, target: Locator): Promise<string> {
  const image = await target.screenshot()
  return page.evaluate(async (base64) => {
    const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0))
    const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }))
    const context = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d')
    if (!context) throw new Error('画像を読めません')
    context.drawImage(bitmap, 0, 0)
    const { data } = context.getImageData(Math.floor(bitmap.width / 2), Math.floor(bitmap.height / 2), 1, 1)
    return `#${[...data.slice(0, 3)].map((value) => value.toString(16).padStart(2, '0')).join('')}`
  }, image.toString('base64'))
}

export const expectColor = (page: Page, target: Locator, color: string): Promise<void> =>
  expect.poll(() => shownColor(page, target)).toBe(color)
