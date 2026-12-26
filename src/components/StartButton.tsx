import { PlayIcon } from 'lucide-react'
import { commands } from '@/session/player'
import { usePlayer } from '@/session/store'
import { ControlButton } from './ControlButton'
import { labels } from './messages'

/** 自動再生が拒否されたときに出す再生ボタン。準備は終わっているので、押すと `play()` だけを呼ぶ(FR-003)。 */
export function StartButton() {
  const blocked = usePlayer((state) => state.session?.phase === 'blocked')
  if (!blocked) return null
  return (
    <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center">
      <ControlButton
        label={labels.play}
        data-testid="start-button"
        className="pointer-events-auto size-20 rounded-full bg-black/70 hover:bg-black/90 dark:hover:bg-black/90 [&_svg:not([class*='size-'])]:size-10"
        onClick={() => commands.togglePlay()}
      >
        <PlayIcon />
      </ControlButton>
    </div>
  )
}
