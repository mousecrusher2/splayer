import { createFileId } from '@/input/file-id'
import { durationOf } from '@/playback/position'
import { readPosition } from '@/storage/positions'
import { applyOutput, type SessionContext, transition } from './context'

/** `play()` を呼び、失敗を状態に反映する。成功したことは `play` イベントで反映する。 */
export async function play(context: SessionContext): Promise<void> {
  try {
    await context.video.play()
  } catch (error) {
    if (context.signal.aborted) return
    const name = error instanceof DOMException ? error.name : ''
    // 中断は無視する。ただし、準備中に中断されたときは、再生ボタンから始められるようにする。
    if (name === 'NotAllowedError' || name === 'AbortError') transition(context, { type: 'play-rejected' })
    else context.fail()
  }
}

/** 位置、速度、音量を設定してから、初回の `play()` を呼ぶ(research.md の R11)。 */
export async function startPlayback(context: SessionContext, position: number | null): Promise<void> {
  const { video } = context
  if (position !== null && position < durationOf(video)) video.currentTime = position
  applyOutput(context)
  await play(context)
}

/** 保存した位置を読んで、再生を始める。 */
export async function prepare(context: SessionContext, file: File): Promise<void> {
  const { store, id, signal } = context
  const fileId = await createFileId(file)
  store.updateSession(id, { fileId })
  const position = fileId === null ? null : await readPosition(fileId)
  if (!signal.aborted) await startPlayback(context, position)
}
