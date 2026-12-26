import { pauseTarget } from '@/playback/frame-step'
import { clampTime } from '@/playback/position'
import { type SessionContext, transition } from './context'

/** `<video>` のイベントを、状態の遷移につなぐ。 */
export function connectMediaEvents(context: SessionContext): void {
  const { store, id, video, signal } = context
  const options = { signal }
  video.addEventListener('play', () => transition(context, { type: 'play' }), options)
  video.addEventListener(
    'pause',
    () => {
      const before = store.session(id)
      transition(context, { type: 'pause', atEnd: video.ended })
      const paused = before?.phase === 'playing' && store.session(id)?.phase === 'paused'
      // すでに再生を再開していたら、位置を動かさない。
      if (!paused || !video.paused || video.seeking) return
      const target = pauseTarget(
        { currentTime: video.currentTime, mediaTime: context.mediaTime },
        before.videoFps,
      )
      if (target !== null) video.currentTime = clampTime(before, target)
    },
    options,
  )
  video.addEventListener(
    'ended',
    () => transition(context, { type: 'ended', heldWhilePaused: context.hold?.wasPaused ?? false }),
    options,
  )
  video.addEventListener('error', () => transition(context, { type: 'error' }), options)
}
