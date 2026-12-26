import { useEffect, useRef } from 'react'
import { usePlayer } from '@/session/store'
import { formatTime } from './format-time'
import { followPosition, useDuration } from './hooks'

/** 現在位置と全体の長さ。 */
export function TimeDisplay() {
  const video = usePlayer((state) => state.session?.video ?? null)
  const duration = useDuration(video)
  const current = useRef<HTMLSpanElement>(null)

  useEffect(() => {
    const show = (seconds: number) => {
      const text = formatTime(seconds)
      if (current.current && current.current.textContent !== text) current.current.textContent = text
    }
    if (!video) {
      show(0)
      return
    }
    return followPosition(video, show)
  }, [video])

  return (
    <div className="px-1 text-sm whitespace-nowrap tabular-nums">
      <span ref={current} data-testid="current-time" />
      <span className="text-muted-foreground"> / </span>
      <span data-testid="duration">{formatTime(duration)}</span>
    </div>
  )
}
