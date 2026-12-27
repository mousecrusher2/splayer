import { useState } from 'react'
import { cn } from '@/lib/utils'
import { chapterAt } from '@/metadata/chapters'
import { storyboardFrameAt } from '@/metadata/storyboard'
import { usePlayer } from '@/session/store'
import type { StoryboardSheet } from '@/session/types'
import { formatTime } from './format-time'
import { useChapters, useObjectUrl } from './hooks'

/** 画像を収める大きさ(px)。 */
const imageBox = { width: 192, height: 144 }

/** シークバーを指した位置の、画像、チャプター名、時刻。 */
export function SeekPreview({ fraction, duration }: { fraction: number; duration: number }) {
  const storyboard = usePlayer((state) => state.session?.data.storyboard ?? null)
  const chapters = useChapters()
  const seconds = fraction * duration
  const chapter = chapterAt(chapters, seconds, duration)
  // 右端では、終わりの時刻を含む場面がないため、わずかに手前の場面を示す。
  const frame = storyboard && storyboardFrameAt(storyboard, Math.min(seconds, duration - 0.001))
  // 最後の画像は小さいことがあるため、1場面の大きさは先頭の画像から求める。
  const first = storyboard?.sheets[0]
  const wide = chapter !== null || frame !== null
  const half = wide ? '6rem' : '1.5rem'

  return (
    <div
      data-testid="seek-preview"
      className={cn(
        'pointer-events-none absolute bottom-full mb-6 flex -translate-x-1/2 flex-col items-center gap-1 text-center text-xs *:rounded-md',
        wide && 'w-48',
      )}
      // 左右の端でも、画面の外にはみ出さない。
      style={{ left: `clamp(${half}, ${fraction * 100}%, calc(100% - ${half}))` }}
    >
      {frame && first && storyboard.columns !== null && storyboard.rows !== null && (
        <StoryboardFrame
          {...frame}
          width={first.width / storyboard.columns}
          height={first.height / storyboard.rows}
        />
      )}
      {chapter && (
        <div className="line-clamp-2 max-w-full bg-popover px-2 py-1 wrap-anywhere">{chapter.title}</div>
      )}
      <div className="bg-popover px-2 py-1 tabular-nums">{formatTime(seconds)}</div>
    </div>
  )
}

/** 場面が並ぶ画像から、1つだけを切り抜いて示す。`width` と `height` は、元の画像での1場面の大きさ。 */
function StoryboardFrame({
  sheet,
  column,
  row,
  width,
  height,
}: {
  sheet: StoryboardSheet
  column: number
  row: number
  width: number
  height: number
}) {
  const url = useObjectUrl(sheet.blob)
  const [loadedUrl, setLoadedUrl] = useState<string | null>(null)
  const scale = Math.min(imageBox.width / width, imageBox.height / height)
  const ready = url !== null && url === loadedUrl

  return (
    <div
      data-testid="storyboard-frame"
      className={cn('relative overflow-hidden', !ready && 'invisible')}
      style={{ width: width * scale, height: height * scale }}
    >
      {url && (
        <img
          src={url}
          alt=""
          draggable={false}
          className="absolute max-w-none"
          style={{
            width: sheet.width * scale,
            height: sheet.height * scale,
            left: -column * width * scale,
            top: -row * height * scale,
          }}
          onLoad={() => setLoadedUrl(url)}
        />
      )}
    </div>
  )
}
