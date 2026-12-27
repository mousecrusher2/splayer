import type { AudioTrackInfo } from '@/session/types'
import type { SelectionRule, UnplayableCodecs } from './protocol'

export type AudioSummary = Readonly<{
  /** 形式を特定できなければ `null`。 */
  codec: string | null
  enabled: boolean
}>

export type FileSummary = Readonly<{
  /** ファイル内での順番に並べた、すべての音声。 */
  audio: readonly AudioSummary[]
  /** 有効な映像があるか。 */
  videoEnabled: boolean
  isMp4: boolean
  /** 形式を特定できないときに、代わりに示す。 */
  extension: string
}>

/** ブラウザが最初に再生する音声の番号。なければ -1(research.md の R5)。 */
function playedIndex(file: FileSummary, rule: SelectionRule, unplayable: UnplayableCodecs): number {
  if (typeof rule === 'object') return rule.nativeIndex ?? -1
  const { audio, videoEnabled, isMp4 } = file
  const rejected = isMp4 ? unplayable.mp4 : unplayable.other
  // 有効フラグに従うのは Chromium の MP4 だけで、すべて無効なら Chromium もフラグを無視する。
  const obeysFlags = rule === 'chromium' && isMp4 && (videoEnabled || audio.some(({ enabled }) => enabled))
  const isSelectable = ({ enabled }: AudioSummary) => enabled || !obeysFlags
  const index = audio.findIndex(
    (summary) => isSelectable(summary) && summary.codec !== null && !rejected.includes(summary.codec),
  )
  // 再生できないと答えた形式でも鳴ることがあるため、ほかになければ最初の音声が鳴るものとみなす。
  return index >= 0 ? index : audio.findIndex(isSelectable)
}

/** ブラウザが最初に再生する音声。どれも再生しなければ `null`。 */
export function selectTrack(
  file: FileSummary,
  rule: SelectionRule,
  unplayable: UnplayableCodecs,
): AudioTrackInfo | null {
  const index = playedIndex(file, rule, unplayable)
  const played = file.audio[index]
  return played ? { index, codec: played.codec ?? file.extension } : null
}
