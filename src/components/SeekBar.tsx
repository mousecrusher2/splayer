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
  const duration = useDuration()
  const empty = !video || duration === 0
  // 再生開始を待つ間は、指した位置の表示だけを受け付ける(FR-044)。
  const disabled = empty || preparing
  const [pointed, setPointed] = useState<number | null>(null)
  const [dragging, setDragging] = useState(false)
  /** ドラッグを始めたときに、シークを受け付けていたセッションの `id`。 */
  const dragTarget = useRef<number | null>(null)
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

  const point = (event: PointerEvent, pressed: boolean) => {
    const fraction = fractionAt(event)
    setPointed(fraction)
    // 待っている間に始めたドラッグは、途中で再生が始まってもシークにしない(FR-044)。
    const accepted = dragTarget.current !== null && dragTarget.current === commands.operable()
    if (pressed && accepted) commands.seekToFraction(fraction)
  }
  const finish = () => setDragging(false)

  return (
    <div
      ref={bar}
      // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- 中に heatmap とチャプターの印を重ねる。
      role="slider"
      tabIndex={disabled ? -1 : 0}
      aria-label={labels.seekBar}
      aria-disabled={disabled}
      aria-valuemin={0}
      aria-valuemax={Math.floor(duration)}
      aria-valuenow={0}
      className={cn(
        'group relative h-5 w-full touch-none outline-none select-none',
        !disabled && 'cursor-pointer',
      )}
      onMouseDown={(event) => event.preventDefault()}
      onPointerDown={(event) => {
        if (empty || event.button !== 0) return
        // タッチでは、離すまで同じ要素に届く。
        if (event.pointerType !== 'touch') event.currentTarget.setPointerCapture(event.pointerId)
        dragTarget.current = commands.operable()
        setDragging(true)
        point(event, true)
      }}
      onPointerMove={(event) => {
        if (!empty) point(event, dragging)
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
      {/* 指した位置の表示は、受け付けない間も薄くしない。 */}
      <div className={cn('absolute inset-0 flex items-center', disabled && 'opacity-50')}>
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
      </div>
      {pointed !== null && !empty && <SeekPreview fraction={pointed} duration={duration} />}
    </div>
  )
}
