import { useLayoutEffect, useRef } from 'react'
import { AnalysisProgress } from './AnalysisProgress'

/** 映像の表示領域。操作部は上に重ねるだけなので、映像の位置と大きさは変わらない。 */
export function VideoSurface({ video }: { video: HTMLVideoElement }) {
  const container = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    container.current?.append(video)
    return () => video.remove()
  }, [video])

  return (
    <div data-testid="surface" className="absolute inset-0">
      <div ref={container} className="absolute inset-0 [&>video]:size-full [&>video]:object-contain" />
      <AnalysisProgress />
    </div>
  )
}
