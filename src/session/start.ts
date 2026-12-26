import { resumeOutput } from '@/playback/gain'
import { durationOf } from '@/playback/position'
import { applyOutput, type SessionContext, transition } from './context'

/** `play()` を呼び、失敗を状態に反映する。成功したことは `play` イベントで反映する。 */
export async function play(context: SessionContext): Promise<void> {
  resumeOutput()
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
  const { store, id, video } = context
  const session = store.session(id)
  if (session && position !== null && position < durationOf(session)) video.currentTime = position
  applyOutput(context)
  await play(context)
}
