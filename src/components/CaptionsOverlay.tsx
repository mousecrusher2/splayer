import { useSyncExternalStore } from 'react'
import { captionLines } from '@/playback/captions'
import { usePlayer } from '@/session/store'
import { useControlsVisible } from './hooks'

/** 映像に重ねる字幕。操作部が出ている間は、その高さのぶん上に動かす(FR-029)。 */
export function CaptionsOverlay() {
  const lines = useSyncExternalStore(captionLines.subscribe, captionLines.get)
  const preparing = usePlayer((state) => state.session?.phase === 'preparing')
  const raised = useControlsVisible()
  if (lines.length === 0 || preparing) return null

  return (
    <div
      data-testid="captions"
      className="pointer-events-none absolute inset-x-0 z-10 flex flex-col items-center gap-1 px-4 text-center text-[clamp(1rem,0.75rem+1.8vmin,2.5rem)] leading-snug transition-[bottom] duration-200"
      style={{ bottom: raised ? 'var(--controls-height)' : '4%' }}
    >
      {lines.map((line, index) => (
        <p
          // oxlint-disable-next-line react/no-array-index-key -- 同じ文が並ぶことがあり、並びのほかに見分けるものがない。
          key={index}
          className="max-w-full rounded-sm bg-black/75 px-2 wrap-anywhere whitespace-pre-line"
        >
          {line}
        </p>
      ))}
    </div>
  )
}
