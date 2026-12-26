import { useEffect } from 'react'
import { autoHide, watchActivity } from '@/controls/auto-hide'
import { cn } from '@/lib/utils'
import { usePlayer } from '@/session/store'
import { ControlBar } from './ControlBar'
import { DropTarget } from './DropTarget'
import { EmptyState } from './EmptyState'
import { useControlsVisible } from './hooks'
import { Notices } from './Notices'
import { StartButton } from './StartButton'
import { VideoSurface } from './VideoSurface'

export function App() {
  const video = usePlayer((state) => state.session?.video ?? null)
  const controlsVisible = useControlsVisible()

  useEffect(() => {
    const watching = new AbortController()
    watchActivity(autoHide, watching.signal)
    return () => watching.abort()
  }, [])

  return (
    <>
      <main
        data-testid="player"
        className={cn('relative h-full w-full overflow-hidden bg-black', !controlsVisible && 'cursor-none')}
      >
        {video ? <VideoSurface video={video} /> : <EmptyState />}
        <StartButton />
        <ControlBar />
        <DropTarget />
      </main>
      <Notices />
    </>
  )
}
