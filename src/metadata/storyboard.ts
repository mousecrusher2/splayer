import type { Storyboard, StoryboardSheet } from '@/session/types'
import { imageSize } from './image-size'
import type { Reader } from './readers'
import type { Arrange } from './video-data'

/** 名前を小文字にしたヘッダー。 */
type Headers = ReadonlyMap<string, string>

function parseHeaders(text: string): Headers {
  const lines = text.replace(/\r?\n[ \t]+/g, ' ').split(/\r?\n/)
  return new Map(
    lines.flatMap((line): [string, string][] => {
      const colon = line.indexOf(':')
      return colon > 0 ? [[line.slice(0, colon).trim().toLowerCase(), line.slice(colon + 1).trim()]] : []
    }),
  )
}

type Part = Readonly<{ headers: Headers; body: Uint8Array<ArrayBuffer> }>

/** `multipart/related` を部分に分ける。中身は元のバイト列のまま返す。 */
function splitParts(bytes: Uint8Array<ArrayBuffer>): Part[] {
  // windows-1252 は1バイトを必ず1文字にするため、文字の位置をそのままバイトの位置として使える。
  const text = new TextDecoder('windows-1252').decode(bytes)
  const contentType = parseHeaders(text.split(/\r?\n\r?\n/, 1)[0] ?? '').get('content-type') ?? ''
  const match = /;\s*boundary=(?:"([^"]+)"|([^\s;"]+))/i.exec(contentType)
  const boundary = match?.[1] ?? match?.[2]
  if (!boundary) throw new Error('boundary がありません')

  const delimiter = `\n--${boundary}`
  const [preamble = '', ...sections] = text.split(delimiter)
  let end = preamble.length
  return sections.flatMap((section) => {
    const start = end + delimiter.length
    end = start + section.length
    const blank = /\r?\n\r?\n/.exec(section)
    if (!blank) return []
    // 区切りの前の改行は、中身ではなく区切りの一部である。
    const bodyEnd = section.endsWith('\r') ? end - 1 : end
    return {
      headers: parseHeaders(section.slice(0, blank.index)),
      body: bytes.subarray(start + blank.index + blank[0].length, bodyEnd),
    }
  })
}

const isImage = ({ headers }: Part) => /^image\//i.test(headers.get('content-type') ?? '')

/** `Content-ID` の先頭の番号。なければ最後に置く。 */
const partNumber = ({ headers }: Part) =>
  Number(/^<?(\d+)/.exec(headers.get('content-id') ?? '')?.[1] ?? Number.MAX_SAFE_INTEGER)

function decodeBody({ headers, body }: Part): Uint8Array<ArrayBuffer> {
  if (headers.get('content-transfer-encoding')?.toLowerCase() !== 'base64') return body
  return Uint8Array.from(atob(new TextDecoder().decode(body)), (char) => char.charCodeAt(0))
}

async function readSheet(part: Part, start: number, duration: number): Promise<StoryboardSheet | null> {
  try {
    const blob = new Blob([decodeBody(part)], { type: part.headers.get('content-type') })
    const url = part.headers.get('content-location') ?? ''
    return { blob, start, duration, url, ...(await imageSize(blob)) }
  } catch {
    return null
  }
}

/** ストーリーボードを読み取る(contracts/input-files.md の5)。 */
export const readStoryboard: Reader = async (file) => {
  const parts = splitParts(new Uint8Array(await file.arrayBuffer()))
  const images = parts.filter(isImage).sort((a, b) => partNumber(a) - partNumber(b))
  const sheets: StoryboardSheet[] = []
  let start = 0
  // 長い動画では画像が数百枚になる。復号した画像でメモリを使い切らないよう、1枚ずつ調べる。
  for (const part of images) {
    const duration = Number(part.headers.get('x.yt-dlp.duration'))
    if (!Number.isFinite(duration) || duration <= 0) continue
    const sheet = await readSheet(part, start, duration)
    if (sheet) sheets.push(sheet)
    start += duration
  }
  if (sheets.length === 0) throw new Error('使える画像がありません')
  return { kind: 'storyboard', sheets }
}

/** URL の `storyboard3_L<n>` の番号から推定する、列数と行数。 */
const estimatedGrids: Readonly<Record<string, readonly [columns: number, rows: number]>> = {
  0: [10, 10],
  1: [10, 10],
  2: [5, 5],
  3: [3, 3],
}

/** 列数、行数、1場面の長さを決める。 */
export const arrangeStoryboard: Arrange = (sheets, layouts) => {
  const [first, second] = sheets
  // 最後の画像は途中の場面で終わることがあるため、1枚だけのときは長さから求められない。
  const averageDuration = (columns: number, rows: number) =>
    first && second ? first.duration / (columns * rows) : null

  const layout = layouts.find(({ urls }) => sheets.some(({ url }) => urls.includes(url)))
  if (layout) {
    const { columns, rows, fps } = layout
    return { columns, rows, frameDuration: fps === null ? averageDuration(columns, rows) : 1 / fps }
  }
  const level = /storyboard3_L(\d+)/.exec(first?.url ?? '')?.[1]
  const grid = level === undefined ? undefined : estimatedGrids[level]
  if (!grid) return { columns: null, rows: null, frameDuration: null }
  const [columns, rows] = grid
  return { columns, rows, frameDuration: averageDuration(columns, rows) }
}

/** 時刻に対応する画像と、その中の場面の位置。表示できる場面がなければ `null`。 */
export function storyboardFrameAt(
  { sheets, columns, rows, frameDuration }: Storyboard,
  seconds: number,
): { sheet: StoryboardSheet; column: number; row: number } | null {
  if (columns === null || rows === null || frameDuration === null) return null
  const sheet = sheets.find(({ start, duration }) => start <= seconds && seconds < start + duration)
  if (!sheet) return null
  const index = Math.floor((seconds - sheet.start) / frameDuration)
  return index < columns * rows ? { sheet, column: index % columns, row: Math.floor(index / columns) } : null
}
