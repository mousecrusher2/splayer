import { useEffect, useLayoutEffect, useRef } from 'react'
import { autoHide } from '@/controls/auto-hide'
import { watchPointer } from '@/controls/pointer'
import { commands } from '@/session/player'
import { store } from '@/session/store'
import { AnalysisProgress } from './AnalysisProgress'
import { CaptionsOverlay } from './CaptionsOverlay'
import { Thumbnail } from './Thumbnail'

/** 映像の表示領域。操作部は上に重ねるだけなので、映像の位置と大きさは変わらない。 */
export function VideoSurface({ video }: { video: HTMLVideoElement }) {
  const surface = useRef<HTMLDivElement>(null)
  const container = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    container.current?.append(video)
    return () => video.remove()
  }, [video])

  useEffect(() => {
    if (!surface.current) return
    const watching = new AbortController()
    watchPointer(surface.current, { commands, store, autoHide, signal: watching.signal })
    return () => watching.abort()
  }, [])

  return (
    <div
      ref={surface}
      data-testid="surface"
      data-tap-toggles-controls
      className="absolute inset-0 touch-none select-none [-webkit-touch-callout:none]"
    >
      <div ref={container} className="absolute inset-0 [&>video]:size-full [&>video]:object-contain" />
      <Thumbnail video={video} />
      <CaptionsOverlay />
      <AnalysisProgress />
    </div>
  )
}
