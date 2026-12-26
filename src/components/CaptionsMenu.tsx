import { CaptionsIcon, CaptionsOffIcon } from 'lucide-react'
import { languageName } from '@/metadata/subtitles/language'
import { activeSubtitle } from '@/playback/captions'
import { commands } from '@/session/player'
import { usePlayer } from '@/session/store'
import type { SubtitleTrack } from '@/session/types'
import { ControlMenu } from './ControlMenu'
import { MenuItem } from './MenuItem'
import { formatSameName, labels } from './messages'

const noSubtitles: readonly SubtitleTrack[] = []

const displayName = ({ lang }: SubtitleTrack) =>
  (lang !== null && languageName(lang)) || labels.unknownLanguage

/** 字幕の一覧(contracts/ui-operations.md の「字幕の一覧」)。 */
export function CaptionsMenu() {
  const on = usePlayer((state) => state.settings.captionsOn)
  const subtitles = usePlayer((state) => state.session?.data.subtitles ?? noSubtitles)
  const shown = usePlayer(activeSubtitle)
  const names = subtitles.map(displayName)

  return (
    <ControlMenu
      label={labels.captions}
      icon={on ? <CaptionsIcon /> : <CaptionsOffIcon />}
      className="max-h-[60vh] w-56 gap-0.5 overflow-y-auto p-1"
    >
      {(close) => {
        const select = (fileName: string | null) => {
          commands.selectCaptions(fileName)
          close()
        }
        return (
          <>
            <MenuItem selected={!on} onSelect={() => select(null)}>
              {labels.captionsOff}
            </MenuItem>
            {subtitles
              .toSorted((a, b) => a.order - b.order)
              .map((track) => {
                const name = displayName(track)
                const unique = names.indexOf(name) === names.lastIndexOf(name)
                return (
                  <MenuItem
                    key={track.fileName}
                    selected={track === shown}
                    onSelect={() => select(track.fileName)}
                  >
                    {unique ? name : formatSameName(name, track.fileName)}
                  </MenuItem>
                )
              })}
          </>
        )
      }}
    </ControlMenu>
  )
}
