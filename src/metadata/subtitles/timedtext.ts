import type { Cue } from '@/session/types'
import { stripFormatting } from './srt'
import { parseXml } from './ttml'
import { decodeEntities } from './vtt'

/** 追記をまとめる前の要素。時刻はミリ秒で、書かれていなければ `NaN`。 */
type Line = Readonly<{ start: number; duration: number; window: string; append: boolean; text: string }>

/** 追記を、同じウィンドウの直前の行につなげる。 */
function joinAppended(lines: readonly Line[]): readonly Cue[] {
  const rows: { start: number; end: number; text: string }[] = []
  /** ウィンドウごとの、追記をつなげる行。 */
  const open = new Map<string, (typeof rows)[number]>()
  for (const { start, duration, window, append, text } of lines) {
    if (text === '' && !(duration > 0)) continue
    if (append && /^\s*\n\s*$/.test(text)) {
      open.delete(window)
      continue
    }
    const end = (start + duration) / 1000
    const row = append ? open.get(window) : undefined
    if (row) {
      row.text += text
      if (end > row.end) row.end = end
      continue
    }
    const added = { start: start / 1000, end, text }
    rows.push(added)
    open.set(window, added)
  }
  return rows
}

const numberOf = (element: Element, name: string) => Number.parseFloat(element.getAttribute(name) ?? '')

/** `srv1` と `srv2` の文は、XML の中に HTML として書かれている。 */
const htmlText = (element: Element) => decodeEntities(stripFormatting(element.textContent))

export function parseSrv1(text: string): readonly Cue[] {
  return Array.from(parseXml(text, 'transcript').getElementsByTagName('text'), (element) => {
    const start = numberOf(element, 'start')
    return { start, end: start + numberOf(element, 'dur'), text: htmlText(element) }
  })
}

const readLine = (element: Element, appendName: string, text: string): Line => ({
  start: numberOf(element, 't'),
  duration: numberOf(element, 'd'),
  window: element.getAttribute('w') ?? '',
  append: element.getAttribute(appendName) === '1',
  text,
})

export function parseSrv2(text: string): readonly Cue[] {
  const elements = parseXml(text, 'timedtext').getElementsByTagName('text')
  return joinAppended(Array.from(elements, (element) => readLine(element, 'append', htmlText(element))))
}

export function parseSrv3(text: string): readonly Cue[] {
  const elements = parseXml(text, 'timedtext').getElementsByTagName('p')
  return joinAppended(Array.from(elements, (element) => readLine(element, 'a', element.textContent)))
}

const isObject = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === 'object' && value !== null

export function parseJson3(text: string): readonly Cue[] {
  const root: unknown = JSON.parse(text)
  if (!isObject(root) || !Array.isArray(root.events)) throw new Error('events がありません')
  const events: readonly unknown[] = root.events
  return joinAppended(
    events.flatMap((event) => {
      // `segs` のない要素は、ウィンドウの定義。
      if (!isObject(event) || !Array.isArray(event.segs)) return []
      const segs: readonly unknown[] = event.segs
      return {
        start: typeof event.tStartMs === 'number' ? event.tStartMs : Number.NaN,
        duration: typeof event.dDurationMs === 'number' ? event.dDurationMs : Number.NaN,
        window: typeof event.wWinId === 'number' ? String(event.wWinId) : '',
        append: event.aAppend === 1,
        text: segs.map((seg) => (isObject(seg) && typeof seg.utf8 === 'string' ? seg.utf8 : '')).join(''),
      }
    }),
  )
}
