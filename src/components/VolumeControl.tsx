import { Volume1Icon, Volume2Icon, VolumeXIcon } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Slider } from '@/components/ui/slider'
import { commands } from '@/session/player'
import { usePlayer } from '@/session/store'
import { ControlButton } from './ControlButton'
import { useKeepControls } from './hooks'
import { labels } from './messages'

export function VolumeControl() {
  const volume = usePlayer((state) => state.settings.volume)
  const muted = usePlayer((state) => state.settings.muted)
  const Icon = muted || volume === 0 ? VolumeXIcon : volume < 0.5 ? Volume1Icon : Volume2Icon
  /** スライダーを押しているポインターの番号。 */
  const [pressing, setPressing] = useState<number | null>(null)
  useKeepControls('volume', pressing !== null)

  useEffect(() => {
    if (pressing === null) return
    const listening = new AbortController()
    const finish = ({ pointerId }: PointerEvent) => {
      if (pointerId === pressing) setPressing(null)
    }
    // 部品の外で離しても受け取れるよう、ウィンドウで待つ。
    const options = { capture: true, signal: listening.signal }
    addEventListener('pointerup', finish, options)
    addEventListener('pointercancel', finish, options)
    return () => listening.abort()
  }, [pressing])

  return (
    <div className="flex items-center gap-1">
      <ControlButton label={muted ? labels.unmute : labels.mute} onClick={() => commands.toggleMute()}>
        <Icon />
      </ControlButton>
      <span id="volume-label" className="sr-only">
        {labels.volume}
      </span>
      <div
        className="w-20"
        onPointerDown={({ button, pointerId }) => {
          if (button === 0) setPressing(pointerId)
        }}
      >
        <Slider
          data-testid="volume"
          aria-labelledby="volume-label"
          value={[Math.round(volume * 100)]}
          onValueChange={(value) =>
            commands.setVolume((Array.isArray(value) ? (value[0] ?? 0) : value) / 100)
          }
        />
      </div>
    </div>
  )
}
