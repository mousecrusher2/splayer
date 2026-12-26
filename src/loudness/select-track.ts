import type { PlayableCodecs, SelectionRule, TrackSelection } from './protocol'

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

export function selectTrack(
  _file: FileSummary,
  _rule: SelectionRule,
  _playable: PlayableCodecs,
): TrackSelection {
  throw new Error('未実装')
}
