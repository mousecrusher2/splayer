import type { Cue } from '@/session/types'
import type { Reader } from '../readers'
import { languageFromFileName, parseLanguageTag } from './language'
import { parseSrt } from './srt'
import { parseJson3, parseSrv1, parseSrv2, parseSrv3 } from './timedtext'
import { parseTtml } from './ttml'
import { parseVtt } from './vtt'

type Parsed = Readonly<{ cues: readonly Cue[]; lang?: string | null }>

/** 拡張子ごとの読み取り処理。読み取れなければ例外を投げる。 */
const parsers = new Map<string, (text: string) => Parsed>([
  ['vtt', parseVtt],
  ['srt', (text) => ({ cues: parseSrt(text) })],
  ['ttml', parseTtml],
  ['srv1', (text) => ({ cues: parseSrv1(text) })],
  ['srv2', (text) => ({ cues: parseSrv2(text) })],
  ['srv3', (text) => ({ cues: parseSrv3(text) })],
  ['json3', (text) => ({ cues: parseJson3(text) })],
])

/** 字幕を読み取る(contracts/input-files.md の「4. 字幕」)。 */
export const readSubtitle: Reader = async (file) => {
  const parse = parsers.get(file.name.split('.').at(-1)?.toLowerCase() ?? '')
  if (!parse) throw new Error('字幕の形式ではありません')
  // `text()` は BOM を取り除く。
  const { cues, lang } = parse((await file.text()).replace(/\r\n?/g, '\n'))
  return {
    kind: 'subtitle',
    fileName: file.name,
    lang: languageFromFileName(file.name) ?? parseLanguageTag(lang ?? ''),
    cues: tidy(cues),
  }
}

/** 空白だけの行と不正な区間を捨て、開始時刻の順に並べる。 */
function tidy(cues: readonly Cue[]): readonly Cue[] {
  return cues
    .map(({ start, end, text }) => ({ start: roundToMs(start), end: roundToMs(end), text: tidyText(text) }))
    .filter(({ start, end, text }) => start >= 0 && end > start && text !== '')
    .sort((a, b) => a.start - b.start)
}

/** 計算の誤差で、形式ごとに時刻がわずかに変わるのを防ぐ。 */
const roundToMs = (seconds: number) => Math.round(seconds * 1000) / 1000

const tidyText = (text: string) =>
  text
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '')
    .join('\n')
