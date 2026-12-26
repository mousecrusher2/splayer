import { useEffect, useState } from 'react'
import { openFiles } from '@/session/player'
import { labels } from './messages'

/** 画面のどこにでもドロップできるようにし、ドラッグ中はそのことを示す。 */
export function DropTarget() {
  const [dragging, setDragging] = useState(false)

  useEffect(() => {
    const listening = new AbortController()
    const { signal } = listening
    const carriesFiles = ({ dataTransfer }: DragEvent) => dataTransfer?.types.includes('Files') ?? false

    addEventListener(
      'dragover',
      (event) => {
        if (!carriesFiles(event)) return
        event.preventDefault()
        setDragging(true)
      },
      { signal },
    )
    addEventListener(
      'dragleave',
      (event) => {
        // ウィンドウの外に出たときだけ、行き先の要素がない。
        if (event.relatedTarget === null) setDragging(false)
      },
      { signal },
    )
    addEventListener(
      'drop',
      (event) => {
        if (!carriesFiles(event)) return
        event.preventDefault()
        setDragging(false)
        openFiles([...(event.dataTransfer?.files ?? [])])
      },
      { signal },
    )
    return () => listening.abort()
  }, [])

  if (!dragging) return null
  return (
    <div className="pointer-events-none absolute inset-0 z-40 flex items-center justify-center bg-black/60 p-8">
      <p className="rounded-xl border-2 border-dashed border-foreground/60 px-10 py-8 text-lg">
        {labels.empty}
      </p>
    </div>
  )
}
