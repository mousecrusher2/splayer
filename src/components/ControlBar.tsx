import { MaximizeIcon, MinimizeIcon, PauseIcon, PlayIcon } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { cn } from '@/lib/utils'
import { commands } from '@/session/player'
import { usePlayer } from '@/session/store'
import { CaptionsMenu } from './CaptionsMenu'
import { ChapterMenu } from './ChapterMenu'
import { ControlButton } from './ControlButton'
import { FilePicker } from './FilePicker'
import { useControlsVisible, useCurrentChapter, useFullscreen } from './hooks'
import { labels } from './messages'
import { RateMenu } from './RateMenu'
import { SeekBar } from './SeekBar'
import { SettingsPanel } from './SettingsPanel'
import { TimeDisplay } from './TimeDisplay'
import { VolumeControl } from './VolumeControl'

/** 映像の下端に重ねる操作部。ファイルを開いていない画面でも、同じものを同じ規則で表示する。 */
export function ControlBar() {
  const visible = useControlsVisible()
  const bar = useRef<HTMLElement>(null)

  useEffect(() => {
    if (!bar.current) return
    // 幅によって段数が変わるため、字幕を上に動かす量は、実際の高さから決める。
    const observer = new ResizeObserver(([entry]) => {
      const height = entry?.borderBoxSize[0]?.blockSize ?? 0
      document.documentElement.style.setProperty('--controls-height', `${height}px`)
    })
    observer.observe(bar.current)
    return () => observer.disconnect()
  }, [])

  return (
    <section
      ref={bar}
      data-testid="controls"
      aria-label={labels.controls}
      className={cn(
        'absolute inset-x-0 bottom-0 z-20 bg-linear-to-t from-black/85 to-transparent px-4 pt-8 pb-2 transition-[opacity,visibility] duration-200',
        !visible && 'invisible opacity-0',
      )}
    >
      <SeekBar />
      {/* 幅が足りなければ、右側のボタンを次の段に送る。 */}
      <div className="flex flex-wrap items-center gap-x-1">
        <div className="flex min-w-0 flex-1 basis-80 items-center gap-1">
          <PlayButton />
          <VolumeControl />
          <TimeDisplay />
          <CurrentChapter />
        </div>
        <div className="ml-auto flex items-center gap-1">
          <FilePicker compact />
          <CaptionsMenu />
          <RateMenu />
          <ChapterMenu />
          <SettingsPanel />
          <FullscreenButton />
        </div>
      </div>
    </section>
  )
}

/** 現在のチャプター名。入りきらない分は省略する。 */
function CurrentChapter() {
  const chapter = useCurrentChapter()
  return (
    <div data-testid="current-chapter" className="min-w-0 flex-1 truncate px-1 text-sm">
      {chapter?.title}
    </div>
  )
}

function PlayButton() {
  const phase = usePlayer((state) => state.session?.phase ?? null)
  const playing = phase === 'playing'
  return (
    <ControlButton
      label={playing ? labels.pause : labels.play}
      disabled={phase === null || phase === 'preparing'}
      onClick={() => commands.togglePlay()}
    >
      {playing ? <PauseIcon /> : <PlayIcon />}
    </ControlButton>
  )
}

function FullscreenButton() {
  const fullscreen = useFullscreen()
  const empty = usePlayer((state) => state.session === null)
  return (
    <ControlButton
      label={fullscreen ? labels.exitFullscreen : labels.fullscreen}
      // ファイルを開いていなくても、全画面を終えることはできる。
      disabled={empty && !fullscreen}
      onClick={() => commands.toggleFullscreen()}
    >
      {fullscreen ? <MinimizeIcon /> : <MaximizeIcon />}
    </ControlButton>
  )
}
