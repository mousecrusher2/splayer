import type { Cue } from '@/session/types'
import { parseTime } from './vtt'

/** XML として読み、ルート要素を確かめて返す。 */
export function parseXml(text: string, rootName: string): Element {
  const document = new DOMParser().parseFromString(text, 'text/xml')
  const root = document.documentElement
  if (document.getElementsByTagName('parsererror').length > 0) throw new Error('XML の構文が正しくありません')
  if (root.localName !== rootName) throw new Error(`ルート要素が ${rootName} ではありません`)
  return root
}

export function parseTtml(text: string): Readonly<{ cues: readonly Cue[]; lang: string | null }> {
  const root = parseXml(text, 'tt')
  for (const br of [...root.getElementsByTagNameNS('*', 'br')]) br.replaceWith('\n')
  const cues = Array.from(root.getElementsByTagNameNS('*', 'p'), (p) => ({
    start: parseTime(p.getAttribute('begin') ?? ''),
    end: parseTime(p.getAttribute('end') ?? ''),
    text: p.textContent,
  }))
  return { cues, lang: root.getAttribute('xml:lang') }
}
