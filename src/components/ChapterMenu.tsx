import { ListIcon } from 'lucide-react'
import { commands } from '@/session/player'
import { ControlMenu } from './ControlMenu'
import { formatTime } from './format-time'
import { useChapters, useCurrentChapter } from './hooks'
import { MenuItem } from './MenuItem'
import { labels } from './messages'

/** チャプターの一覧。選ぶと、その開始時刻へ移動する。 */
export function ChapterMenu() {
  const chapters = useChapters()
  const current = useCurrentChapter()

  return (
    <ControlMenu
      label={labels.chapters}
      icon={<ListIcon />}
      disabled={chapters.length === 0}
      className="max-h-[60vh] w-72 gap-0.5 overflow-y-auto p-1"
    >
      {(close) =>
        chapters.map((chapter) => (
          <MenuItem
            key={chapter.start}
            selected={chapter === current}
            onSelect={() => {
              commands.seekTo(chapter.start)
              close()
            }}
          >
            <span className="flex gap-2">
              <span className="min-w-0 flex-1">{chapter.title}</span>
              <span className="text-muted-foreground tabular-nums">{formatTime(chapter.start)}</span>
            </span>
          </MenuItem>
        ))
      }
    </ControlMenu>
  )
}
