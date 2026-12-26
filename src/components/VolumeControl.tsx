import { Volume1Icon, Volume2Icon, VolumeXIcon } from 'lucide-react'
import { Slider } from '@/components/ui/slider'
import { commands } from '@/session/player'
import { usePlayer } from '@/session/store'
import { ControlButton } from './ControlButton'
import { labels } from './messages'

export function VolumeControl() {
  const volume = usePlayer((state) => state.settings.volume)
  const muted = usePlayer((state) => state.settings.muted)
  const Icon = muted || volume === 0 ? VolumeXIcon : volume < 0.5 ? Volume1Icon : Volume2Icon

  return (
    <div className="flex items-center gap-1">
      <ControlButton label={muted ? labels.unmute : labels.mute} onClick={() => commands.toggleMute()}>
        <Icon />
      </ControlButton>
      <span id="volume-label" className="sr-only">
        {labels.volume}
      </span>
      <div className="w-20">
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
