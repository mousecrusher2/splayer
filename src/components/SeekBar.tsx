import { type PointerEvent, useEffect, useRef, useState } from 'react'
import { cn } from '@/lib/utils'
import { commands } from '@/session/player'
import { usePlayer } from '@/session/store'
import type { HeatmapSegment } from '@/session/types'
import { formatTime } from './format-time'
import { Heatmap } from './Heatmap'
import { followPosition, useChapters, useDuration, useKeepControls } from './hooks'
import { labels } from './messages'
import { SeekPreview } from './SeekPreview'

const noHeatmap: readonly HeatmapSegment[] = []

/** ポインターの横位置を、0〜1 の割合にする。 */
function fractionAt({ currentTarget, clientX }: PointerEvent): number {
  const { left, width } = currentTarget.getBoundingClientRect()
  return width > 0 ? Math.min(Math.max((clientX - left) / width, 0), 1) : 0
}

/** シークバー。すべての表示が、同じ「時刻 ÷ 全体の長さ」の横位置を使う。 */
export function SeekBar() {
  const video = usePlayer((state) => state.session?.video ?? null)
  const preparing = usePlayer((state) => state.session?.phase === 'preparing')
  const heatmap = usePlayer((state) => state.session?.data.heatmap ?? noHeatmap)
  const chapters = useChapters()
  const duration = useDuration(video)
  const disabled = !video || preparing || duration === 0
  const [pointed, setPointed] = useState<number | null>(null)
  const [dragging, setDragging] = useState(false)
  const bar = useRef<HTMLDivElement>(null)
  const played = useRef<HTMLDivElement>(null)
  const thumb = useRef<HTMLDivElement>(null)
  useKeepControls('seek', dragging)

  useEffect(() => {
    const show = (seconds: number) => {
      const percent = duration > 0 ? Math.min((seconds / duration) * 100, 100) : 0
      if (played.current) played.current.style.width = `${percent}%`
      if (thumb.current) thumb.current.style.left = `${percent}%`
      bar.current?.setAttribute('aria-valuenow', String(Math.floor(seconds)))
      bar.current?.setAttribute('aria-valuetext', formatTime(seconds))
    }
    if (!video) {
      show(0)
      return
    }
    return followPosition(video, show)
  }, [video, duration])

  const point = (event: PointerEvent, seek: boolean) => {
    const fraction = fractionAt(event)
    setPointed(fraction)
    if (seek) commands.seekToFraction(fraction)
  }
  const finish = () => setDragging(false)

  return (
    <div
      ref={bar}
      role="slider"
      tabIndex={disabled ? -1 : 0}
      aria-label={labels.seekBar}
      aria-disabled={disabled}
      aria-valuemin={0}
      aria-valuemax={Math.floor(duration)}
      aria-valuenow={0}
      className={cn(
        'group relative flex h-5 w-full touch-none items-center outline-none select-none',
        disabled ? 'opacity-50' : 'cursor-pointer',
      )}
      onMouseDown={(event) => event.preventDefault()}
      onPointerDown={(event) => {
        if (disabled || event.button !== 0) return
        // タッチでは、離すまで同じ要素に届く。
        if (event.pointerType !== 'touch') event.currentTarget.setPointerCapture(event.pointerId)
        setDragging(true)
        point(event, true)
      }}
      onPointerMove={(event) => {
        if (!disabled) point(event, dragging)
      }}
      onPointerUp={(event) => {
        finish()
        if (event.pointerType === 'touch') setPointed(null)
      }}
      onPointerCancel={() => {
        finish()
        setPointed(null)
      }}
      onPointerLeave={() => {
        if (!dragging) setPointed(null)
      }}
    >
      <div className="pointer-events-none absolute inset-x-0 bottom-1/2 h-9">
        <Heatmap segments={heatmap} duration={duration} />
      </div>
      <div className="relative h-1 w-full rounded-full bg-white/30 transition-[height] group-hover:h-1.5 group-focus-visible:h-1.5">
        <div ref={played} className="absolute inset-y-0 left-0 rounded-full bg-red-500" />
        {chapters.map(
          ({ start }) =>
            start > 0 && (
              <div
                key={start}
                data-testid="chapter-mark"
                className="absolute inset-y-0 w-0.5 -translate-x-1/2 bg-black"
                style={{ left: `${(start / duration) * 100}%` }}
              />
            ),
        )}
      </div>
      <div
        ref={thumb}
        className="pointer-events-none absolute size-3 -translate-x-1/2 rounded-full bg-red-500 group-focus-visible:ring-3 group-focus-visible:ring-ring"
      />
      {pointed !== null && !disabled && <SeekPreview fraction={pointed} duration={duration} />}
    </div>
  )
}
