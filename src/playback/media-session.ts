import type { Commands } from '@/controls/commands'
import type { Store } from '@/session/store'

/** メディアキーを受け取る。停止キーは、その位置での一時停止とする(research.md の R10)。 */
export function connectMediaSession(commands: Commands, store: Store, signal: AbortSignal): void {
  if (!('mediaSession' in navigator)) return
  const handlers: readonly [MediaSessionAction, () => void][] = [
    [
      'play',
      () => {
        if (store.get().session?.phase !== 'playing') commands.togglePlay()
      },
    ],
    ['pause', () => commands.pause()],
    ['stop', () => commands.pause()],
  ]
  const set = (action: MediaSessionAction, handler: (() => void) | null) => {
    try {
      navigator.mediaSession.setActionHandler(action, handler)
    } catch {
      // このブラウザにない種類のメディアキー。
    }
  }
  for (const [action, handler] of handlers) set(action, handler)
  signal.addEventListener('abort', () => {
    for (const [action] of handlers) set(action, null)
  })
}
