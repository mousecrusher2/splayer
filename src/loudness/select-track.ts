import type { PlayableCodecs, SelectionRule, TrackSelection } from './protocol'

export type AudioSummary = Readonly<{
  /** 形式を特定できなければ `null`。 */
  codec: string | null
  enabled: boolean
}>

export type FileSummary = Readonly<{
  /** ファイル内での順番に並べた、すべての音声。 */
  audio: readonly AudioSummary[]
  /** 無効なものも含めて、映像があるか。 */
  hasVideo: boolean
  /** 有効な映像があるか。 */
  videoEnabled: boolean
  isMp4: boolean
  /** 形式を特定できないときに、代わりに示す。 */
  extension: string
}>

/** ブラウザが最初に再生する音声の番号。どれも再生しなければ `null`(research.md の R5)。 */
function playedIndex(file: FileSummary, rule: SelectionRule, playable: PlayableCodecs): number | null {
  if (typeof rule === 'object') return rule.nativeIndex
  const { audio, hasVideo, videoEnabled, isMp4 } = file
  const codecs = isMp4 ? playable.mp4 : playable.other
  // 有効フラグに従うのは Chromium の MP4 だけで、すべて無効なら Chromium もフラグを無視する。
  const obeysFlags = rule === 'chromium' && isMp4 && (videoEnabled || audio.some(({ enabled }) => enabled))
  const index = audio.findIndex(
    ({ codec, enabled }) => codec !== null && codecs.includes(codec) && (enabled || !obeysFlags),
  )
  if (index >= 0) return index
  if (hasVideo) return null
  // 映像のないファイルを開けたなら、音声は必ず再生されている。`playable` は、単体の MP3 や FLAC などでの対応を表さない。
  const firstEnabled = audio.findIndex(({ enabled }) => enabled)
  return Math.max(firstEnabled, 0)
}

export function selectTrack(
  file: FileSummary,
  rule: SelectionRule,
  playable: PlayableCodecs,
): TrackSelection {
  const { audio, extension } = file
  const first = audio.find(({ enabled }) => enabled) ?? audio[0]
  if (!first) return { track: null, unplayable: null }
  const index = playedIndex(file, rule, playable)
  const played = index === null ? undefined : audio[index]
  return index === null || !played
    ? { track: null, unplayable: { codec: first.codec ?? extension } }
    : { track: { index, codec: played.codec ?? extension }, unplayable: null }
}
