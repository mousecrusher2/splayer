import { CaptionsIcon, CaptionsOffIcon, MaximizeIcon, MinimizeIcon, PauseIcon, PlayIcon } from 'lucide-react'
import { cn } from '@/lib/utils'
import { commands } from '@/session/player'
import { usePlayer } from '@/session/store'
import { ControlButton } from './ControlButton'
import { FilePicker } from './FilePicker'
import { useControlsVisible, useFullscreen } from './hooks'
import { labels } from './messages'
import { RateMenu } from './RateMenu'
import { SeekBar } from './SeekBar'
import { SettingsPanel } from './SettingsPanel'
import { TimeDisplay } from './TimeDisplay'
import { VolumeControl } from './VolumeControl'

/** 映像の下端に重ねる操作部。ファイルを開いていない画面でも、同じものを同じ規則で表示する。 */
export function ControlBar() {
  const visible = useControlsVisible()

  return (
    <section
      data-testid="controls"
      aria-label={labels.controls}
      className={cn(
        'absolute inset-x-0 bottom-0 z-20 bg-linear-to-t from-black/85 to-transparent px-4 pt-8 pb-2 transition-[opacity,visibility] duration-200',
        !visible && 'invisible opacity-0',
      )}
    >
      <SeekBar />
      <div className="flex items-center gap-1">
        <PlayButton />
        <VolumeControl />
        <TimeDisplay />
        <div className="flex-1" />
        <FilePicker compact />
        <CaptionsButton />
        <RateMenu />
        <SettingsPanel />
        <FullscreenButton />
      </div>
    </section>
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

function CaptionsButton() {
  const on = usePlayer((state) => state.settings.captionsOn)
  return (
    <ControlButton label={labels.captions} aria-pressed={on} onClick={() => commands.toggleCaptions()}>
      {on ? <CaptionsIcon /> : <CaptionsOffIcon />}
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
