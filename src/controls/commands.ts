import { enterFullscreen, exitFullscreen, isFullscreen } from '@/playback/fullscreen'
import { clampTime, durationOf, isAtEnd } from '@/playback/position'
import { applyOutput, type SessionContext } from '@/session/context'
import { play } from '@/session/start'
import type { Store } from '@/session/store'

/**
 * キー、ポインター、ボタン、メディアキーが呼ぶ操作(contracts/ui-operations.md の「1. コマンド」)。
 * `current` は、開いているセッションを返す。
 */
export function createCommands(store: Store, current: () => SessionContext | null) {
  /** 再生とシークを受け付けるセッション。準備中は、入力方法によらず無視する(FR-044)。 */
  const ready = (): SessionContext | null => {
    const context = current()
    const session = context && store.session(context.id)
    return session && session.phase !== 'preparing' ? context : null
  }

  const applySettings = () => {
    const context = current()
    if (context) applyOutput(context)
  }

  const seek = (context: SessionContext, seconds: number) => {
    const { id, video } = context
    const ended = store.session(id)?.phase === 'ended'
    video.currentTime = clampTime(video, seconds)
    // 末尾で止まった要素は、シークしても自動では再開しない(FR-042)。
    if (ended && !isAtEnd(video)) void play(context)
  }

  return {
    togglePlay() {
      const context = ready()
      if (!context) return
      const { id, video } = context
      if (store.session(id)?.phase === 'playing') {
        video.pause()
        return
      }
      if (isAtEnd(video)) video.currentTime = 0
      void play(context)
    },

    pause() {
      ready()?.video.pause()
    },

    seekTo(seconds: number) {
      const context = ready()
      if (context) seek(context, seconds)
    },

    seekToFraction(fraction: number) {
      const context = ready()
      if (!context) return
      const duration = durationOf(context.video)
      if (Number.isFinite(duration)) seek(context, duration * fraction)
    },

    setRate(rate: number) {
      store.updateSettings({ rate })
      applySettings()
    },

    setVolume(volume: number) {
      store.updateSettings({ volume: Math.min(Math.max(volume, 0), 1) })
      applySettings()
    },

    toggleMute() {
      store.updateSettings({ muted: !store.get().settings.muted })
      applySettings()
    },

    toggleCaptions() {
      store.updateSettings({ captionsOn: !store.get().settings.captionsOn })
    },

    toggleFullscreen() {
      if (isFullscreen()) {
        exitFullscreen()
        return
      }
      const context = current()
      if (context) enterFullscreen(context.video)
    },

    exitFullscreen,
  }
}

export type Commands = ReturnType<typeof createCommands>
