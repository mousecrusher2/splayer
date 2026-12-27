import type { Cue } from '@/session/types'
import { parseInterval } from './vtt'

/** 書式のタグを取り除く。文に書かれた `<` を消さないよう、書式に使うものだけを対象にする。 */
export function stripFormatting(text: string): string {
  return text.replaceAll(/<\/?(?:b|i|u|s|font)\b[^>]*>/gi, '')
}

export function parseSrt(text: string): readonly Cue[] {
  const lines = text.split('\n')
  // 文に空行が入っていても途切れないよう、次の時刻の行までを1件とみなす。
  const timings = lines.flatMap((line, index) => (/^\s*[\d:.,]+\s*-->/.test(line) ? [index] : []))
  const cues = timings.flatMap((timing, index) => {
    const interval = parseInterval(lines[timing] ?? '')
    if (!interval) return []
    const next = timings[index + 1]
    const body = lines.slice(timing + 1, next)
    if (next !== undefined && /^\s*\d+\s*$/.test(body.at(-1) ?? '')) body.pop()
    // `{\an8}` は表示位置の指定。
    return [{ ...interval, text: stripFormatting(body.join('\n')).replaceAll(/\{\\[^}]*\}/g, '') }]
  })
  if (cues.length === 0 && text.trim() !== '') throw new Error('有効な時刻の区間がありません')
  return cues
}
