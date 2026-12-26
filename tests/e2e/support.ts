import { fileURLToPath } from 'node:url'
import { test as base, expect, type Locator, type Page } from '@playwright/test'
import { labels, messages } from '../../src/components/messages'

export { expect, labels, messages }

const fromHere = (path: string) => fileURLToPath(new URL(path, import.meta.url))

/** `pnpm fixtures` で作った素材。 */
export const media = (name: string) => fromHere(`../fixtures/generated/${name}`)
/** 手で書いた、yt-dlp の出力の見本。 */
export const ytdlp = (name: string) => fromHere(`../fixtures/ytdlp/${name}`)

/** 自動で行う検査。すべてのテストで、1件でも見つかれば失敗にする。 */
type Watch = { problems: string[] }

export const test = base.extend<{ watch: Watch }>({
  watch: [
    async ({ page, browser, baseURL }, use, testInfo) => {
      testInfo.annotations.push({
        type: 'browser',
        description: `${browser.browserType().name()} ${browser.version()}`,
      })
      const watch: Watch = { problems: [] }
      watchPage(page, watch, baseURL ?? '')
      await page.addInitScript(() => {
        document.addEventListener('securitypolicyviolation', (event) => {
          console.error(`Content Security Policy: ${event.violatedDirective} ${event.blockedURI}`)
        })
      })
      await use(watch)
      expect(watch.problems).toEqual([])
    },
    { auto: true },
  ],
})

/** CSP の違反、外部への通信、開いた後の HTTP リクエスト、捕まえていない例外を記録する(FR-004)。 */
export function watchPage(page: Page, { problems }: Watch, baseURL: string): void {
  let loaded = false
  page.on('framenavigated', () => {
    loaded = false
  })
  page.on('load', () => {
    loaded = true
  })
  page.on('request', (request) => {
    const url = new URL(request.url())
    if (url.protocol === 'blob:' || url.protocol === 'data:') return
    if (url.origin !== new URL(baseURL).origin) problems.push(`外部への通信: ${url}`)
    else if (loaded && !request.isNavigationRequest()) problems.push(`開いた後のリクエスト: ${url}`)
  })
  page.on('console', (message) => {
    if (/Content[- ]Security[- ]Policy/i.test(message.text())) problems.push(`CSP: ${message.text()}`)
  })
  page.on('pageerror', (error) => problems.push(`例外: ${error.stack ?? error}`))
}

export async function openApp(page: Page): Promise<void> {
  await page.goto('/', { waitUntil: 'load' })
  await expect(page.getByTestId('player')).toBeVisible()
}

type Payload = { name: string; mimeType: string; buffer: Buffer }
/** ファイルのパス、または名前と中身。同じ名前のファイルを含めるときは、別のフォルダーのパスを使う。 */
export type Files = string | string[] | Payload | Payload[]

export const textFile = (name: string, content: string): Payload => ({
  name,
  mimeType: 'text/plain',
  buffer: Buffer.from(content),
})

/** 「ファイルを開く」で選ぶ。 */
export async function chooseFiles(page: Page, files: Files): Promise<void> {
  await page.getByTestId('file-input').first().setInputFiles(files)
}

/** 画面にドロップする。 */
export async function dropFiles(page: Page, files: Files): Promise<void> {
  const input = await page.evaluateHandle(() => {
    const element = document.createElement('input')
    element.type = 'file'
    element.multiple = true
    element.hidden = true
    return document.body.appendChild(element)
  })
  await input.setInputFiles(files)
  await input.evaluate((element) => {
    const transfer = new DataTransfer()
    for (const file of element.files ?? []) transfer.items.add(file)
    element.remove()
    const target = document.elementFromPoint(innerWidth / 2, innerHeight / 3) ?? document.body
    for (const type of ['dragenter', 'dragover', 'drop']) {
      target.dispatchEvent(
        new DragEvent(type, { bubbles: true, cancelable: true, composed: true, dataTransfer: transfer }),
      )
    }
  })
}

export type Playback = {
  currentTime: number
  duration: number
  paused: boolean
  ended: boolean
  rate: number
  volume: number
  muted: boolean
}

/** 画面に出ている `<video>` の状態。確かめている途中の候補は、画面に置かれないので含まない。 */
export async function playback(page: Page): Promise<Playback | null> {
  return page.evaluate(() => {
    const video = document.querySelector('video')
    if (!video) return null
    const { currentTime, duration, paused, ended, playbackRate: rate, volume, muted } = video
    return { currentTime, duration, paused, ended, rate, volume, muted }
  })
}

const read = async <K extends keyof Playback>(page: Page, key: K) => (await playback(page))?.[key]

/** 再生が進んでいることを、位置の変化で確かめる。 */
export async function expectPlaying(page: Page): Promise<void> {
  await expect.poll(() => read(page, 'paused')).toBe(false)
  const before = (await read(page, 'currentTime')) ?? 0
  await expect.poll(() => read(page, 'currentTime')).toBeGreaterThan(before)
}

export async function expectPaused(page: Page): Promise<void> {
  await expect.poll(() => read(page, 'paused')).toBe(true)
  const before = await read(page, 'currentTime')
  await page.waitForTimeout(300)
  expect(await read(page, 'currentTime')).toBe(before)
}

/** 再生位置が `seconds` の近くにあることを確かめる。再生中の遅れは `after` 秒まで許す。 */
export async function expectTime(page: Page, seconds: number, after = 1.5, before = 0.1): Promise<void> {
  await expect
    .poll(async () => {
      const time = (await read(page, 'currentTime')) ?? Number.NaN
      return time >= seconds - before && time <= seconds + after ? 'ok' : `${time}(期待: ${seconds})`
    })
    .toBe('ok')
}

/** 再生を止めずに位置だけを変える。操作部の確認ではないテストの準備に使う。 */
export async function jumpTo(page: Page, seconds: number): Promise<void> {
  await page.evaluate((time) => {
    const video = document.querySelector('video')
    if (!video) throw new Error('動画がありません')
    video.currentTime = time < 0 ? video.duration + time : time
  }, seconds)
}

export const controls = (page: Page): Locator => page.getByTestId('controls')
export const notice = (page: Page, text: string): Locator =>
  page.getByTestId('notice').filter({ hasText: text })
export const button = (page: Page, name: string): Locator => page.getByRole('button', { name, exact: true })

/** 操作部が見えるようにポインターを動かす。 */
export async function showControls(page: Page): Promise<void> {
  const { width, height } = page.viewportSize() ?? { width: 1280, height: 720 }
  await page.mouse.move(width / 2, height / 3)
  await page.mouse.move(width / 2 + 5, height / 3 + 5)
  await expect(controls(page)).toBeVisible()
}

/**
 * 最初の `play()` だけを、自動再生の拒否と同じ例外にする。Playwright の操作は利用者の操作とみなされ、
 * ブラウザの設定を変えても自動再生が拒否されないため。
 */
export async function rejectFirstPlay(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const play = HTMLMediaElement.prototype.play
    HTMLMediaElement.prototype.play = () => {
      HTMLMediaElement.prototype.play = play
      return Promise.reject(new DOMException('play() was rejected by the test', 'NotAllowedError'))
    }
  })
}

declare global {
  interface Window {
    heldReads: { name: string; release: () => void }[]
  }
}

/** `names` のファイルの読み取りを、`releaseRead` を呼ぶまで止める。 */
export async function holdReads(page: Page, names: string[]): Promise<void> {
  await page.addInitScript((held) => {
    window.heldReads = []
    for (const method of ['text', 'arrayBuffer', 'bytes'] as const) {
      const original = Blob.prototype[method] as (() => Promise<unknown>) | undefined
      if (!original) continue
      Object.defineProperty(Blob.prototype, method, {
        configurable: true,
        writable: true,
        async value(this: Blob) {
          if (this instanceof File && held.includes(this.name)) {
            const { promise, resolve } = Promise.withResolvers<void>()
            window.heldReads.push({ name: this.name, release: resolve })
            await promise
          }
          return original.call(this)
        },
      })
    }
  }, names)
}

/** 止めている読み取りのうち、`name` のファイルの `index` 番目(指定した順)を進める。 */
export async function releaseRead(page: Page, name: string, index = 0): Promise<void> {
  await page.waitForFunction(
    ([target, position]) => window.heldReads.filter((read) => read.name === target).length > position,
    [name, index] as const,
  )
  await page.evaluate(
    ([target, position]) => window.heldReads.filter((read) => read.name === target)[position]?.release(),
    [name, index] as const,
  )
}
