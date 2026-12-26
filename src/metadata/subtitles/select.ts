import type { SubtitleTrack } from '@/session/types'

/** 表示する字幕を決める(data-model.md の「表示する字幕の決め方」)。 */
export function selectSubtitle(
  _tracks: readonly SubtitleTrack[],
  _options: Readonly<{ selectedSubtitle: string | null; captionLang: string | null }>,
): SubtitleTrack | null {
  throw new Error('未実装')
}
