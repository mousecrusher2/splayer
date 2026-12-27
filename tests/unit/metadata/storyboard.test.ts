import { readFile } from 'node:fs/promises'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { readInfoJson } from '@/metadata/info-json'
import { arrangeStoryboard, readStoryboard, storyboardFrameAt } from '@/metadata/storyboard'
import { emptyVideoData, mergeReading, type Reading } from '@/metadata/video-data'
import type { Storyboard, StoryboardLayout, StoryboardSheet } from '@/session/types'

const signature = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]
const encode = (text: string) => new TextEncoder().encode(text)

/** 大きさだけが正しい PNG。後ろに、区切りや改行と間違えやすいバイトを含むすべての値を並べる。 */
function image(width: number, height: number): Uint8Array<ArrayBuffer> {
  const header = new DataView(new ArrayBuffer(24))
  signature.forEach((byte, index) => {
    header.setUint8(index, byte)
  })
  header.setUint32(16, width)
  header.setUint32(20, height)
  const everyByte = Array.from({ length: 256 }, (_, value) => value)
  return new Uint8Array([
    ...new Uint8Array(header.buffer),
    ...everyByte,
    ...encode('\r\n\r\n--x\r\n\r\n'),
    0xff,
    0x0d,
  ])
}

const close = vi.fn()

beforeEach(() => {
  close.mockClear()
  vi.stubGlobal('createImageBitmap', async (blob: Blob) => {
    const bytes = await blob.arrayBuffer()
    const matches = signature.every((byte, index) => new Uint8Array(bytes)[index] === byte)
    if (!matches) throw new DOMException('復号できない', 'InvalidStateError')
    const view = new DataView(bytes)
    return { width: view.getUint32(16), height: view.getUint32(20), close }
  })
})
afterEach(() => vi.unstubAllGlobals())

type Part = Readonly<{ headers: readonly string[]; body: Uint8Array<ArrayBuffer> | string }>

const part = (
  index: number,
  duration: string | null,
  body: Part['body'] = image(30, 20),
  ...extra: string[]
): Part => ({
  headers: [
    `Content-ID: <${index}.b0undary@yt-dlp.github.io.invalid>`,
    'Content-type: image/png',
    `Content-location: https://example.invalid/M${index}.png`,
    ...(duration === null ? [] : [`X.yt-dlp.Duration: ${duration}`]),
    ...extra,
  ],
  body,
})
const html: Part = { headers: ['Content-Type: text/html; charset=utf-8'], body: '<!DOCTYPE html>' }

function mhtml(
  parts: readonly Part[],
  contentType = 'Content-type: multipart/related; boundary="b0undary"; type="text/html"',
): File {
  const content = parts.flatMap(({ headers, body }) => [
    ['--b0undary', ...headers, '', ''].join('\r\n'),
    body,
    '\r\n',
  ])
  return new File(
    ['MIME-Version: 1.0\r\n', contentType, '\r\n\r\n', ...content, '--b0undary--\r\n\r\n'],
    'a.mhtml',
  )
}

async function read(file: File): Promise<Extract<Reading, { kind: 'storyboard' }>> {
  const reading = await readStoryboard(file)
  if (reading.kind !== 'storyboard') throw new Error(`種類が違います: ${reading.kind}`)
  return reading
}
const sample = async (name: string) =>
  new File([await readFile(new URL(`../../fixtures/ytdlp/${name}`, import.meta.url))], name)
const bytesOf = async (sheet: StoryboardSheet | undefined) =>
  new Uint8Array((await sheet?.blob.arrayBuffer()) ?? [])

describe('.mhtml の読み取り', () => {
  it('yt-dlp の形のファイルから、画像と時刻を取り出す', async () => {
    expect(await read(await sample('sample.mhtml'))).toMatchObject({
      kind: 'storyboard',
      sheets: [
        { start: 0, duration: 12, url: 'https://example.invalid/hidden/sb/M0.png', width: 192, height: 72 },
        { start: 12, duration: 8, url: 'https://example.invalid/hidden/sb/M1.png', width: 192, height: 72 },
      ],
    })
  })

  it('バイナリの画像を、1バイトも変えずに取り出す', async () => {
    const { sheets } = await read(mhtml([html, part(0, '10'), part(1, '5', image(7, 5))]))
    expect(await bytesOf(sheets[0])).toEqual(image(30, 20))
    expect(await bytesOf(sheets[1])).toEqual(image(7, 5))
    expect(sheets[0]?.blob.type).toBe('image/png')
    expect(close).toHaveBeenCalledTimes(2)
  })

  it('base64 の画像を復元する', async () => {
    const lines = Buffer.from(image(30, 20)).toString('base64').replaceAll(/.{76}/g, '$&\r\n')
    const file = mhtml([html, part(0, '10', lines, 'Content-Transfer-Encoding: Base64')])
    const { sheets } = await read(file)
    expect(await bytesOf(sheets[0])).toEqual(image(30, 20))
  })

  it('ヘッダー名の大文字と小文字を区別しない', async () => {
    const { headers, body } = part(0, '10')
    const upper = headers.map((line) => line.replace(/^[^:]+/, (name) => name.toUpperCase()))
    const file = mhtml([{ headers: upper, body }], 'CONTENT-TYPE: multipart/related; boundary="b0undary"')
    expect((await read(file)).sheets).toMatchObject([{ duration: 10, url: 'https://example.invalid/M0.png' }])
  })

  it('引用符のない boundary も、折り返したヘッダーも読める', async () => {
    const file = mhtml(
      [part(0, '10')],
      'Content-Type: multipart/related;\r\n boundary=b0undary; type="text/html"',
    )
    expect((await read(file)).sheets).toHaveLength(1)
  })

  it('Content-ID の番号順に並べ、開始時刻をそれまでの長さの合計にする', async () => {
    const { sheets } = await read(mhtml([part(10, '3'), html, part(2, '2.5'), part(0, '10')]))
    expect(sheets).toMatchObject([
      { url: 'https://example.invalid/M0.png', start: 0, duration: 10 },
      { url: 'https://example.invalid/M2.png', start: 10, duration: 2.5 },
      { url: 'https://example.invalid/M10.png', start: 12.5, duration: 3 },
    ])
  })

  it('復号できない画像を除いても、後の画像の時刻はずれない', async () => {
    const { sheets } = await read(mhtml([part(0, '10'), part(1, '10', '壊れた画像'), part(2, '4')]))
    expect(sheets).toMatchObject([{ start: 0 }, { start: 20, duration: 4 }])
  })

  it.each([null, '', 'abc', '0', '-1', 'NaN', 'Infinity'])('長さが %j の画像を除く', async (duration) => {
    expect((await read(mhtml([part(0, '10'), part(1, duration)]))).sheets).toHaveLength(1)
    await expect(readStoryboard(mhtml([html, part(0, duration)]))).rejects.toThrow()
  })

  it.each([
    ['boundary がない', mhtml([part(0, '10')], 'Content-type: multipart/related')],
    ['Content-type がない', mhtml([part(0, '10')], 'Subject: boundary="b0undary"')],
    ['空のファイル', new File([], 'a.mhtml')],
    ['画像がない', mhtml([html])],
    ['復号できる画像がない', mhtml([html, part(0, '10', '壊れた画像'), part(1, '10', '')])],
    ['base64 として読めない', mhtml([part(0, '10', '***', 'Content-Transfer-Encoding: base64')])],
  ])('読み取れない: %s', async (_, file) => {
    await expect(readStoryboard(file)).rejects.toThrow()
  })

  it('MHTML でないファイルは読み取れない', async () => {
    await expect(readStoryboard(await sample('unreadable.mhtml'))).rejects.toThrow()
  })
})

const sheet = (url: string, start = 0, duration = 100): StoryboardSheet => ({
  blob: new Blob(),
  start,
  duration,
  url,
  width: 100,
  height: 100,
})
const undecided = { columns: null, rows: null, frameDuration: null }

describe('配置の決め方', () => {
  const urlOf = (level: string, index = 0) =>
    `https://example.invalid/sb/storyboard3_${level}/M${index}.jpg?sqp=a`
  const layout: StoryboardLayout = { urls: [urlOf('L2'), urlOf('L2', 1)], columns: 4, rows: 6, fps: 0.2 }

  it('URL の一致する .info.json の配置を、URL からの推定より優先する', () => {
    const other = { ...layout, urls: ['other'], columns: 9 }
    expect(arrangeStoryboard([sheet(urlOf('L2'))], [other, layout])).toEqual({
      columns: 4,
      rows: 6,
      frameDuration: 5,
    })
  })

  it('配置に fps がなければ、先頭の画像の長さから1場面の長さを求める', () => {
    const sheets = [sheet(urlOf('L2'), 0, 120), sheet(urlOf('L2', 1), 120, 7)]
    expect(arrangeStoryboard(sheets, [{ ...layout, fps: null }])).toEqual({
      columns: 4,
      rows: 6,
      frameDuration: 5,
    })
  })

  it('配置に fps がなく、画像が1枚だけなら、1場面の長さは決まらない', () => {
    expect(arrangeStoryboard([sheet(urlOf('L2'))], [{ ...layout, fps: null }])).toEqual({
      columns: 4,
      rows: 6,
      frameDuration: null,
    })
  })

  it('最初の画像を読み取れなくても、残りの画像の URL で照合する', () => {
    expect(arrangeStoryboard([sheet(urlOf('L2', 1))], [layout])).toMatchObject({ columns: 4, rows: 6 })
  })

  it.each([
    ['L0', 10, 10],
    ['L1', 10, 10],
    ['L2', 5, 5],
    ['L3', 3, 3],
  ])('一致する配置がなければ、URL の %s から推定する', (level, columns, rows) => {
    const sheets = [sheet(urlOf(level)), sheet(urlOf(level, 1), 100, 7)]
    const other = { ...layout, urls: ['other'] }
    expect(arrangeStoryboard(sheets, [other])).toEqual({
      columns,
      rows,
      frameDuration: 100 / (columns * rows),
    })
  })

  it('推定した配置で画像が1枚だけなら、1場面の長さは決まらない', () => {
    expect(arrangeStoryboard([sheet(urlOf('L1'))], [])).toEqual({
      columns: 10,
      rows: 10,
      frameDuration: null,
    })
  })

  it.each(['L4', 'L10', 'L'])('知らない %s からは推定しない', (level) => {
    expect(arrangeStoryboard([sheet(urlOf(level)), sheet(urlOf(level, 1), 100)], [])).toEqual(undecided)
  })

  it('どちらもなければ決まらない', () => {
    expect(arrangeStoryboard([sheet('a'), sheet('b', 100)], [])).toEqual(undecided)
  })
})

it('fps のない .info.json でも、時刻に合う場面を選べる', async () => {
  const info = JSON.parse(await (await sample('sample.info.json')).text())
  for (const format of info.formats) delete format.fps
  const withoutFps = new File([JSON.stringify(info)], 'sample.info.json')
  let data = mergeReading(emptyVideoData, await readInfoJson(withoutFps), 0, arrangeStoryboard)
  data = mergeReading(data, await readStoryboard(await sample('sample.mhtml')), 1, arrangeStoryboard)
  const { storyboard } = data
  expect(storyboard).toMatchObject({ columns: 3, rows: 2, frameDuration: 2 })
  // 12 秒の画像に 3×2 の場面が並ぶ。9 秒は、5番目の場面(下の段の中央)になる。
  expect(storyboard && storyboardFrameAt(storyboard, 9)).toMatchObject({ column: 1, row: 1 })
})

describe('複数ある場合の選び方', () => {
  const files = ['sample.mhtml', 'sample-L3.mhtml', 'sample.info.json'] as const
  type Name = (typeof files)[number]

  /** `[ファイル, 指定順]` を、読み込みが終わった順に統合する。 */
  async function merge(...inputs: [Name, number][]) {
    let data = emptyVideoData
    for (const [name, inputOrder] of inputs) {
      const reader = name === 'sample.info.json' ? readInfoJson : readStoryboard
      data = mergeReading(data, await reader(await sample(name)), inputOrder, arrangeStoryboard)
    }
    return data.storyboard
  }
  const fine = { columns: 3, rows: 2, frameDuration: 2, sheets: [{ duration: 12 }, { duration: 8 }] }
  const coarse = { columns: 3, rows: 3, frameDuration: 2, sheets: [{ duration: 18 }, { duration: 2 }] }

  it('1場面の画素数が多いほうを使う', async () => {
    const info: [Name, number] = ['sample.info.json', 0]
    expect(await merge(info, ['sample.mhtml', 1], ['sample-L3.mhtml', 2])).toMatchObject(fine)
    expect(await merge(info, ['sample-L3.mhtml', 2], ['sample.mhtml', 1])).toMatchObject(fine)
  })

  it('配置の決まるものを、決まらないものより優先する', async () => {
    expect(await merge(['sample.mhtml', 1], ['sample-L3.mhtml', 0])).toMatchObject(coarse)
    expect(await merge(['sample-L3.mhtml', 0], ['sample.mhtml', 1])).toMatchObject(coarse)
  })

  it('どれも決まらなければ、後から指定したものを使う', async () => {
    expect(await merge(['sample.mhtml', 1], ['sample.mhtml', 0])).toMatchObject({
      ...undecided,
      inputOrder: 1,
    })
  })

  it('.info.json を後から加えると、配置が決まる', async () => {
    expect(await merge(['sample.mhtml', 0])).toMatchObject(undecided)
    expect(await merge(['sample.mhtml', 0], ['sample.info.json', 1])).toMatchObject(fine)
  })
})

describe('時刻から場面を求める計算', () => {
  // 3列×2行で1場面2秒。2枚目は途中の場面で終わり、その後に、読み取れなかった画像の分の空きがある。
  const board: Storyboard = {
    sheets: [sheet('a', 0, 12), sheet('b', 12, 8), sheet('c', 30, 12)],
    columns: 3,
    rows: 2,
    frameDuration: 2,
    inputOrder: 0,
  }

  it.each([
    [0, 'a', 0, 0],
    [1.99, 'a', 0, 0],
    [2, 'a', 1, 0],
    [5.5, 'a', 2, 0],
    [6, 'a', 0, 1],
    [11.99, 'a', 2, 1],
    [12, 'b', 0, 0],
    [19.99, 'b', 0, 1],
    [30, 'c', 0, 0],
  ])('%d 秒は %s の %d 列 %d 行', (seconds, url, column, row) => {
    expect(storyboardFrameAt(board, seconds)).toMatchObject({ sheet: { url }, column, row })
  })

  it.each([-1, 20, 29.99, 42, Number.NaN])('%d 秒を含む画像はない', (seconds) => {
    expect(storyboardFrameAt(board, seconds)).toBeNull()
  })

  it.each([{ columns: null }, { rows: null }, { frameDuration: null }])(
    '配置に決まらない項目があれば表示しない: %j',
    (change) => {
      expect(storyboardFrameAt({ ...board, ...change }, 0)).toBeNull()
    },
  )

  it('番号が1枚の場面の数を超えたら表示しない', () => {
    expect(storyboardFrameAt({ ...board, frameDuration: 1 }, 5.5)).toMatchObject({ column: 2, row: 1 })
    expect(storyboardFrameAt({ ...board, frameDuration: 1 }, 6)).toBeNull()
  })
})
