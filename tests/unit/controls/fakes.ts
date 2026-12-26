import { vi } from 'vitest'
import { createCommands } from '@/controls/commands'
import type { SessionContext } from '@/session/context'
import type { Phase } from '@/session/types'
import { addCandidate, createStore } from '../session/fakes'

/** 長さ 100 秒の動画。 */
function createVideo(phase: Phase, currentTime: number) {
  const video = {
    currentTime,
    duration: 100,
    ended: phase === 'ended',
    paused: phase !== 'playing',
    playbackRate: 1,
    volume: 1,
    muted: false,
    play: vi.fn(async () => {
      video.paused = false
    }),
    pause: vi.fn(() => {
      video.paused = true
    }),
  }
  return video
}

/** 実際のコマンドと、テストから切り替えられるセッション。 */
export function createPlayer() {
  const store = createStore()
  let current: SessionContext | null = null
  return {
    store,
    commands: createCommands(store, () => current),
    /** 新しいセッションに切り替え、その動画を返す。 */
    open(phase: Phase, currentTime = 10) {
      const video = createVideo(phase, currentTime)
      const element = video as unknown as HTMLVideoElement
      const id = addCandidate(store, 'video.mp4', element)
      store.acceptCandidate()
      store.updateSession(id, { phase })
      const { signal } = new AbortController()
      current = { store, id, video: element, signal, fail: vi.fn(), hold: null, mediaTime: null }
      return video
    },
    setPhase(phase: Phase) {
      if (current) store.updateSession(current.id, { phase })
    },
  }
}
