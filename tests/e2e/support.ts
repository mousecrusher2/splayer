import { randomUUID } from 'node:crypto'
import { mkdir, readFile, utimes, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  type Browser,
  type BrowserContext,
  type BrowserContextOptions,
  test as base,
  expect,
  type Locator,
  type Page,
} from '@playwright/test'
import {
  formatSameName,
  formatSeconds,
  keyDescriptions,
  labels,
  messages,
} from '../../src/components/messages'

export { expect, formatSameName, formatSeconds, keyDescriptions, labels, messages }

const fromHere = (path: string) => fileURLToPath(new URL(path, import.meta.url))

/** `pnpm fixtures` で作った素材。 */
export const media = (name: string) => fromHere(`../fixtures/generated/${name}`)
/** 手で書いた、yt-dlp の出力の見本。 */
export const ytdlp = (name: string) => fromHere(`../fixtures/ytdlp/${name}`)

/** 自動で行う検査。すべてのテストで、1件でも見つかれば失敗にする。 */
type Watch = { problems: string[] }
type Fixtures = {
  watch: Watch
  /** `page` とは別のコンテキストにページを作る。同じ検査の対象に加え、テストの終わりに閉じる。 */
  newPage: (options?: BrowserContextOptions, owner?: Browser) => Promise<Page>
}

export const test = base.extend<Fixtures>({
  watch: [
    async ({ page, browser, baseURL }, use, testInfo) => {
      testInfo.annotations.push({
        type: 'browser',
        description: `${browser.browserType().name()} ${browser.version()}`,
      })
      const watch: Watch = { problems: [] }
      await watchPage(page, watch, baseURL ?? '')
      await use(watch)
      expect(watch.problems).toEqual([])
    },
    { auto: true },
  ],
  newPage: async ({ watch, browser, baseURL }, use) => {
    const contexts = new Set<BrowserContext>()
    await use(async (options, owner = browser) => {
      const context = await owner.newContext({ ...(baseURL === undefined ? {} : { baseURL }), ...options })
      contexts.add(context)
      context.on('close', () => contexts.delete(context))
      const page = await context.newPage()
      await watchPage(page, watch, baseURL ?? '')
      return page
    })
    for (const context of [...contexts]) await context.close()
  },
})

/** CSP の違反、外部への通信、開いた後の HTTP リクエスト、捕まえていない例外を記録する(FR-004)。 */
async function watchPage(page: Page, { problems }: Watch, baseURL: string): Promise<void> {
  const { origin } = new URL(baseURL)
  let fetching = false
  let loaded = false
  page.on('load', () => {
    // Firefox は、遷移する前の空のページの `load` を、遷移した後に知らせることがある。
    loaded = fetching
  })
  page.on('request', (request) => {
    const url = new URL(request.url())
    if (url.protocol === 'blob:' || url.protocol === 'data:') return
    // タブのアイコンは、ページの読み込みと関係なくブラウザが取りに行く。
    if (url.origin === origin && url.pathname === '/favicon.svg') return
    if (url.origin !== origin) problems.push(`外部への通信: ${url}`)
    if (request.isNavigationRequest()) {
      // 画面の通知と通信の通知は順序が入れ替わることがあるため、通信だけで区切る。
      fetching = false
      loaded = false
      return
    }
    if (loaded) problems.push(`開いた後のリクエスト: ${url}`)
    fetching = true
  })
  page.on('console', (message) => {
    if (/Content[- ]Security[- ]Policy/i.test(message.text())) problems.push(`CSP: ${message.text()}`)
  })
  page.on('pageerror', (error) => problems.push(`例外: ${error.stack ?? error}`))
  await page.addInitScript(() => {
    document.addEventListener('securitypolicyviolation', (event) => {
      console.error(`Content Security Policy: ${event.violatedDirective} ${event.blockedURI}`)
    })
  })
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
    document.body.append(element)
    return element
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
  // 一時停止すると、表示中のフレームの中央へ位置を揃える。
  await page.waitForTimeout(150)
  await page.waitForFunction(() => document.querySelector('video')?.seeking !== true)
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

/** ページの中で実行し、次の `play()` だけを拒否させる。 */
function rejectOnce(): void {
  const play = HTMLMediaElement.prototype.play
  HTMLMediaElement.prototype.play = () => {
    HTMLMediaElement.prototype.play = play
    return Promise.reject(new DOMException('play() was rejected by the test', 'NotAllowedError'))
  }
}

/**
 * 最初の `play()` だけを、自動再生の拒否と同じ例外にする。Playwright の操作は利用者の操作とみなされ、
 * ブラウザの設定を変えても自動再生が拒否されないため。
 */
export async function rejectFirstPlay(page: Page): Promise<void> {
  await page.addInitScript(rejectOnce)
}

/** 開いているページで、次の `play()` だけを拒否させる。 */
export const rejectNextPlay = (page: Page): Promise<void> => page.evaluate(rejectOnce)

declare global {
  interface Window {
    heldReads: { name: string; release: () => void }[]
    /** 次に作られる `<video>` を止めるか。 */
    holdsNextMedia: boolean
    heldMedia: { video: HTMLVideoElement; settle: (type: 'loadeddata' | 'error') => void } | null
  }
}

/** `chooseHeldMedia` を使えるようにする。ページを開く前に呼ぶ。 */
export async function holdMedia(page: Page): Promise<void> {
  await page.addInitScript(() => {
    window.holdsNextMedia = false
    window.heldMedia = null
    const createElement = Document.prototype.createElement as (...args: unknown[]) => HTMLElement
    Document.prototype.createElement = function (this: Document, ...args: unknown[]) {
      const element = createElement.apply(this, args)
      if (!window.holdsNextMedia || !(element instanceof HTMLVideoElement)) return element
      window.holdsNextMedia = false
      let held = true
      // 最初に登録するため、アプリより先に受け取る。
      for (const type of ['loadeddata', 'error']) {
        element.addEventListener(type, (event) => held && event.stopImmediatePropagation())
      }
      window.heldMedia = {
        video: element,
        settle: (type) => {
          held = false
          element.dispatchEvent(new Event(type))
        },
      }
      return element
    }
  })
}

/** 再生できるかどうかを `settleMedia` まで決めないメディアを選び、メタデータが読めるまで待つ。 */
export async function chooseHeldMedia(page: Page, files: Files): Promise<void> {
  await page.evaluate(() => {
    window.holdsNextMedia = true
  })
  await chooseFiles(page, files)
  await page.waitForFunction(() => (window.heldMedia?.video.readyState ?? 0) >= 1)
}

/** `chooseHeldMedia` で選んだメディアを、再生できる(`loadeddata`)か、できない(`error`)ことにする。 */
export const settleMedia = (page: Page, type: 'loadeddata' | 'error'): Promise<void> =>
  page.evaluate((event) => window.heldMedia?.settle(event), type)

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
    ([target, position]) => window.heldReads.filter((held) => held.name === target).length > position,
    [name, index] as const,
  )
  await page.evaluate(
    ([target, position]) => window.heldReads.filter((held) => held.name === target)[position]?.release(),
    [name, index] as const,
  )
}

export const seekBar = (page: Page): Locator => page.getByRole('slider', { name: labels.seekBar })

/** 要素の左端から `fraction`(0〜1)の位置。 */
export async function pointAt(target: Locator, fraction: number): Promise<{ x: number; y: number }> {
  const box = await target.boundingBox()
  if (!box) throw new Error('要素が見えません')
  return { x: box.x + box.width * fraction, y: box.y + box.height / 2 }
}

/** 照合の条件を1つずつ変えたファイル。 */
export type FileVariation = {
  name?: string
  /** 末尾に足すバイト数。 */
  extraBytes?: number
  modified?: Date
  /** `matched` は照合する範囲の中、`unmatched` は外の1バイトだけを変える。 */
  edit?: 'matched' | 'unmatched'
}

const paddingBytes = 600_000

/**
 * `source` の後ろに、再生に影響しない `free` の箱を足した MP4 を作り、パスを返す。中身を変えるときは、
 * この箱の中だけを書き換えるため、どの版も同じように再生できる。
 */
export async function writeVariation(
  directory: string,
  source: string,
  { name = 'same.mp4', extraBytes = 0, modified = new Date(1_760_000_000_000), edit }: FileVariation = {},
): Promise<string> {
  const original = await readFile(source)
  const padding = Buffer.alloc(paddingBytes + extraBytes)
  padding.writeUInt32BE(padding.length)
  padding.write('free', 4, 'latin1')
  const bytes = Buffer.concat([original, padding])
  // 末尾の 64 KiB は照合する範囲に入り、その直前は、中央の 64 KiB にも入らない。
  const edited = edit === 'matched' ? bytes.length - 100 : bytes.length - 65536 - 100
  if (edit) bytes[edited] = 1
  const folder = join(directory, randomUUID())
  await mkdir(folder, { recursive: true })
  const path = join(folder, name)
  await writeFile(path, bytes)
  await utimes(path, modified, modified)
  return path
}
