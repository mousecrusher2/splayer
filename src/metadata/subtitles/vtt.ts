import type { Cue } from '@/session/types'

/** `時:分:秒` の時刻を秒にする。読めなければ `NaN`。小数点は `srt` だけが `,` で書く。 */
export function parseTime(text: string): number {
  const match = /^(?:(\d+):)?(\d{1,2}):(\d{1,2}(?:[.,]\d+)?)$/.exec(text.trim())
  if (!match) return Number.NaN
  const [, hours = '0', minutes = '', seconds = ''] = match
  return Number(hours) * 3600 + Number(minutes) * 60 + Number(seconds.replace(',', '.'))
}

/** `開始 --> 終了` の行を読む。後ろに続く位置などの設定は捨てる。有効な区間でなければ `null`。 */
export function parseInterval(line: string): Pick<Cue, 'start' | 'end'> | null {
  const match = /^\s*(\S+)\s*-->\s*(\S+)/.exec(line)
  if (!match) return null
  const start = parseTime(match[1] ?? '')
  const end = parseTime(match[2] ?? '')
  return end > start ? { start, end } : null
}

/** HTML の実体参照を1回だけ復元する。タグは解釈せず、文字として残す。 */
export function decodeEntities(text: string): string {
  if (!text.includes('&')) return text
  // `<body>` の前の空白は HTML の解析で失われるため、タグを補って先頭の空白を残す。
  const source = `<body>${text.replaceAll('<', '&lt;')}`
  return new DOMParser().parseFromString(source, 'text/html').body.textContent
}

export function parseVtt(text: string): Readonly<{ cues: readonly Cue[]; lang: string | null }> {
  if (!text.startsWith('WEBVTT')) throw new Error('WEBVTT で始まっていません')
  const blocks = text.split(/\n{2,}/)
  const cues = blocks.flatMap((block) => {
    const lines = block.split('\n')
    const timing = lines.findIndex((line) => line.includes('-->'))
    const interval = parseInterval(lines[timing] ?? '')
    if (!interval) return []
    const body = lines.slice(timing + 1).join('\n')
    return [{ ...interval, text: decodeEntities(body.replaceAll(/<[^>]*>/g, '')) }]
  })
  return { cues, lang: /^Language:(.*)$/m.exec(blocks[0] ?? '')?.[1]?.trim() ?? null }
}
