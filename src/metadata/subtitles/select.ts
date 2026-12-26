import type { SubtitleTrack } from '@/session/types'
import { primaryLanguage } from './language'

/** 表示する字幕を決める(data-model.md の「表示する字幕の決め方」)。 */
export function selectSubtitle(
  tracks: readonly SubtitleTrack[],
  {
    selectedSubtitle,
    captionLang,
  }: Readonly<{ selectedSubtitle: string | null; captionLang: string | null }>,
): SubtitleTrack | null {
  const ordered = tracks.toSorted((a, b) => a.order - b.order)
  const selected = ordered.find(({ fileName }) => fileName === selectedSubtitle)
  if (selected) return selected
  if (captionLang !== null) {
    const primary = primaryLanguage(captionLang)
    const preferred =
      ordered.find(({ lang }) => lang === captionLang) ??
      ordered.find(({ lang }) => lang !== null && primaryLanguage(lang) === primary)
    if (preferred) return preferred
  }
  return ordered[0] ?? null
}
