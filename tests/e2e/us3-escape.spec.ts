import type { Locator, Page } from '@playwright/test'
import { formatRate } from '../../src/components/messages'
import {
  button,
  chooseFiles,
  expect,
  expectPlaying,
  labels,
  media,
  openApp,
  showControls,
  test,
} from './support'

const isFullscreen = (page: Page) => page.evaluate(() => document.fullscreenElement !== null)

/** 開くものと、開いているかの見分け方。 */
const openers: Record<string, { open: (page: Page) => Promise<void>; content: (page: Page) => Locator }> = {
  再生速度のメニュー: {
    open: async (page) => {
      await showControls(page)
      await button(page, labels.rate).click()
    },
    content: (page) => button(page, formatRate(1.25)),
  },
  キー操作の一覧: {
    open: (page) => page.keyboard.press('?'),
    content: (page) => page.getByTestId('key-help'),
  },
}

test.beforeEach(async ({ page }) => {
  await openApp(page)
  await chooseFiles(page, media('video.mp4'))
  await expectPlaying(page)
})

for (const [name, { open, content }] of Object.entries(openers)) {
  test(`US3-13: 全画面では、1回目の Esc で全画面だけを終え、2回目で${name}を閉じる`, async ({ page }) => {
    await page.keyboard.press('f')
    await expect.poll(() => isFullscreen(page)).toBe(true)
    await open(page)
    await expect(content(page)).toBeVisible()

    await page.keyboard.press('Escape')
    await expect.poll(() => isFullscreen(page)).toBe(false)
    await page.waitForTimeout(400)
    await expect(content(page)).toBeVisible()

    await page.keyboard.press('Escape')
    await expect(content(page)).toBeHidden()
    await expectPlaying(page)
  })

  test(`US3-13: ブラウザが先に全画面を終えても、${name}は開いたままになる`, async ({ page }) => {
    await page.keyboard.press('f')
    await expect.poll(() => isFullscreen(page)).toBe(true)
    await open(page)
    await expect(content(page)).toBeVisible()
    await page.evaluate(() => document.exitFullscreen())
    await expect.poll(() => isFullscreen(page)).toBe(false)
    await page.waitForTimeout(400)
    await expect(content(page)).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(content(page)).toBeHidden()
  })

  test(`US3-13: 全画面でなければ、1回の Esc で${name}を閉じる`, async ({ page }) => {
    await open(page)
    await expect(content(page)).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(content(page)).toBeHidden()
  })
}
