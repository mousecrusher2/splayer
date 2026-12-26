import type { Chapter, HeatmapSegment, StoryboardLayout } from '@/session/types'
import type { Reader } from './readers'

type JsonObject = Readonly<Record<string, unknown>>

const isObject = (value: unknown): value is JsonObject =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const isPositiveInteger = (value: unknown): value is number => Number.isInteger(value) && Number(value) > 0

/** 有限の数だけを通す。JSON でも `1e999` は無限大になる。 */
const finite = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) ? value : null

/** 配列の要素を1つずつ読み、読めたものだけを残す。配列でなければ、項目がないものとする。 */
function collect<T>(value: unknown, read: (item: JsonObject) => T | null): T[] {
  if (!Array.isArray(value)) return []
  return value.filter(isObject).flatMap((item) => read(item) ?? [])
}

function readRange(item: JsonObject): { start: number; end: number } | null {
  const start = finite(item.start_time)
  const end = finite(item.end_time)
  return start !== null && end !== null && start >= 0 && end > start ? { start, end } : null
}

function readSegment(item: JsonObject): HeatmapSegment | null {
  const range = readRange(item)
  const value = finite(item.value)
  return range && value !== null && value >= 0 && value <= 1 ? { ...range, value } : null
}

function readChapter(item: JsonObject): Chapter | null {
  const range = readRange(item)
  const { title } = item
  return range && typeof title === 'string' ? { ...range, title } : null
}

function readLayout({ ext, columns, rows, fps: rate, fragments }: JsonObject): StoryboardLayout | null {
  if (ext !== 'mhtml' || !isPositiveInteger(columns) || !isPositiveInteger(rows)) return null
  const fps = finite(rate)
  const urls = collect(fragments, ({ url }) => (typeof url === 'string' ? url : null))
  if (urls.length === 0) return null
  return { urls, columns, rows, fps: fps !== null && fps > 0 ? fps : null }
}

/** ストーリーボードを選んで取得した `.info.json` では、`fps` が画像の間隔になる(research.md の R8)。 */
function readFps({ fps: value, vcodec }: JsonObject): number | null {
  const fps = finite(value)
  return fps !== null && fps >= 1 && vcodec !== 'none' ? fps : null
}

/** `.info.json` から、使う項目だけを取り出す(contracts/input-files.md の3)。 */
export const readInfoJson: Reader = async (file) => {
  const info: unknown = JSON.parse(await file.text())
  if (!isObject(info)) throw new Error('最上位がオブジェクトではありません')
  return {
    kind: 'info',
    heatmap: collect(info.heatmap, readSegment),
    chapters: collect(info.chapters, readChapter),
    fps: readFps(info),
    storyboardLayouts: collect(info.formats, readLayout),
  }
}
