import type {
  Storyboard,
  StoryboardArrangement,
  StoryboardLayout,
  StoryboardSheet,
  SubtitleTrack,
  Thumbnail,
  VideoData,
} from '@/session/types'

/** 読み取れたファイル1件分の内容。指定順は、読み込む側(`load-data.ts`)が添える。 */
export type Reading =
  | Readonly<{ kind: 'info' } & Pick<VideoData, 'heatmap' | 'chapters' | 'fps' | 'storyboardLayouts'>>
  | Readonly<{ kind: 'subtitle' } & Pick<SubtitleTrack, 'fileName' | 'lang' | 'cues'>>
  | Readonly<{ kind: 'storyboard'; sheets: readonly StoryboardSheet[] }>
  | Readonly<{ kind: 'thumbnail' } & Thumbnail>

/** ストーリーボードの画像の並べ方を決める処理。 */
export type Arrange = (
  sheets: readonly StoryboardSheet[],
  layouts: readonly StoryboardLayout[],
) => StoryboardArrangement

const undecided: Arrange = () => ({ columns: null, rows: null, frameDuration: null })

export const emptyVideoData: VideoData = {
  heatmap: [],
  chapters: [],
  fps: null,
  storyboardLayouts: [],
  infoOrder: null,
  subtitles: [],
  thumbnail: null,
  storyboard: null,
}

/** 読み取れた結果を、後から指定したものを優先する規則で1つにまとめる(data-model.md の「VideoData」)。 */
export function mergeReading(
  data: VideoData,
  reading: Reading,
  inputOrder: number,
  arrange: Arrange = undecided,
): VideoData {
  switch (reading.kind) {
    case 'info': {
      if (data.infoOrder !== null && data.infoOrder > inputOrder) return data
      const { kind: _, ...info } = reading
      const { storyboard } = data
      return {
        ...data,
        ...info,
        infoOrder: inputOrder,
        storyboard: storyboard && { ...storyboard, ...arrange(storyboard.sheets, info.storyboardLayouts) },
      }
    }
    case 'subtitle':
      return { ...data, subtitles: mergeSubtitle(data.subtitles, reading, inputOrder) }
    case 'storyboard': {
      const { sheets } = reading
      const added: Storyboard = { sheets, inputOrder, ...arrange(sheets, data.storyboardLayouts) }
      return { ...data, storyboard: preferredStoryboard(data.storyboard, added) }
    }
    case 'thumbnail': {
      const { blob, width, height } = reading
      const current = data.thumbnail
      if (current && current.width * current.height >= width * height) return data
      return { ...data, thumbnail: { blob, width, height } }
    }
  }
}

function mergeSubtitle(
  tracks: readonly SubtitleTrack[],
  { fileName, lang, cues }: Pick<SubtitleTrack, 'fileName' | 'lang' | 'cues'>,
  inputOrder: number,
): readonly SubtitleTrack[] {
  const current = tracks.find((track) => track.fileName === fileName)
  // 名前ごとに1件だけを残し、取り除くことはないため、件数がそのまま読み込めた順番になる。
  if (!current) return [...tracks, { fileName, lang, cues, order: tracks.length, inputOrder }]
  if (current.inputOrder > inputOrder) return tracks
  return tracks.map((track) => (track === current ? { ...current, lang, cues, inputOrder } : track))
}

/** 1場面の画素数。配置が決まっていなければ `null`。 */
function framePixels({ sheets, columns, rows }: Storyboard): number | null {
  const sheet = sheets[0]
  if (!sheet || columns === null || rows === null) return null
  return (sheet.width / columns) * (sheet.height / rows)
}

function preferredStoryboard(current: Storyboard | null, added: Storyboard): Storyboard {
  if (!current) return added
  // 配置の決まっていないものは、どの画素数よりも小さいものとして比べる。
  const difference = (framePixels(added) ?? -1) - (framePixels(current) ?? -1)
  if (difference !== 0) return difference > 0 ? added : current
  return added.inputOrder > current.inputOrder ? added : current
}
