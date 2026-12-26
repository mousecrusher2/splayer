import { type SessionContext, transition } from './context'

/** `<video>` のイベントを、状態の遷移につなぐ。 */
export function connectMediaEvents(context: SessionContext): void {
  const { video, signal } = context
  const options = { signal }
  video.addEventListener('play', () => transition(context, { type: 'play' }), options)
  video.addEventListener('pause', () => transition(context, { type: 'pause', atEnd: video.ended }), options)
  video.addEventListener(
    'ended',
    () => transition(context, { type: 'ended', heldWhilePaused: context.hold?.wasPaused ?? false }),
    options,
  )
  video.addEventListener('error', () => transition(context, { type: 'error' }), options)
}
