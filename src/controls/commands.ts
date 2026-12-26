import { adjacentChapter } from '@/metadata/chapters'
import { stepTarget } from '@/playback/frame-step'
import { enterFullscreen, exitFullscreen, isFullscreen } from '@/playback/fullscreen'
import { clampTime, durationOf, isAtEnd } from '@/playback/position'
import { applyOutput, type SessionContext, transition } from '@/session/context'
import { play } from '@/session/start'
import type { Store } from '@/session/store'
import type { HoldState } from '@/session/types'
import { beginHold, endHold } from './hold'

const rateStep = 0.25
const minRate = 0.25
const maxRate = 2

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
    const session = store.session(id)
    if (!session) return
    video.currentTime = clampTime(session, seconds)
    // 末尾で止まった要素は、シークしても自動では再開しない(FR-042)。
    if (session.phase === 'ended' && !isAtEnd(video)) void play(context)
  }

  /** 長押しの間に、再生の状態か速度を変えるときは、先に長押しを終える。 */
  const releaseHold = () => {
    const context = current()
    if (context) endHold(context)
  }

  const setRate = (rate: number) => {
    releaseHold()
    store.updateSettings({ rate })
    applySettings()
  }

  const setVolume = (volume: number) => {
    store.updateSettings({ volume: Math.min(Math.max(volume, 0), 1) })
    applySettings()
  }

  return {
    /**
     * 再生とシークの操作を受け付けるセッションの `id`。受け付けなければ `null`。操作の途中で持ち続けても、終わった
     * セッションの動画やファイルを残さないよう、識別子だけを渡す。
     */
    operable: (): number | null => ready()?.id ?? null,

    togglePlay() {
      const context = ready()
      if (!context) return
      releaseHold()
      const { video } = context
      if (!video.paused) {
        video.pause()
        return
      }
      if (isAtEnd(video)) video.currentTime = 0
      void play(context)
    },

    pause() {
      const context = ready()
      if (!context) return
      releaseHold()
      context.video.pause()
    },

    seekBy(seconds: number) {
      const context = ready()
      if (context) seek(context, context.video.currentTime + seconds)
    },

    seekTo(seconds: number) {
      const context = ready()
      if (context) seek(context, seconds)
    },

    seekToFraction(fraction: number) {
      const context = ready()
      const session = context && store.session(context.id)
      if (!context || !session) return
      const duration = durationOf(session)
      if (Number.isFinite(duration)) seek(context, duration * fraction)
    },

    /** 一時停止中に1フレーム動かす。最後まで再生した後は、戻すことだけができる(FR-019、FR-042)。 */
    stepFrame(direction: 1 | -1) {
      const context = ready()
      const session = context && store.session(context.id)
      if (!context || !session) return
      const { video } = context
      const stepsBackFromEnd = session.phase === 'ended' && direction === -1
      if (video.videoWidth === 0 || !video.paused || (session.phase === 'ended' && !stepsBackFromEnd)) return
      // シークの途中では、最後に表示したフレームは移動先と関係がない。
      const mediaTime = video.seeking ? null : context.mediaTime
      const rates = { videoFps: session.videoFps, dataFps: session.data.fps }
      const target = stepTarget({ currentTime: video.currentTime, mediaTime }, rates, direction)
      transition(context, { type: 'step-back' })
      video.currentTime = clampTime(session, target)
    },

    chapter(direction: 1 | -1) {
      const context = ready()
      const session = context && store.session(context.id)
      if (!context || !session) return
      const { video } = context
      const chapters = session.data.chapters.filter(({ start }) => start < durationOf(session))
      const target = adjacentChapter(chapters, video.currentTime, direction)
      if (target) seek(context, target.start)
    },

    setRate,

    stepRate(direction: 1 | -1) {
      const { rate } = store.get().settings
      setRate(Math.min(Math.max(rate + direction * rateStep, minRate), maxRate))
    },

    setVolume,

    /** 音量を 5% 上げるか下げる。 */
    stepVolume(direction: 1 | -1) {
      setVolume(Math.round(store.get().settings.volume * 100 + direction * 5) / 100)
    },

    toggleMute() {
      store.updateSettings({ muted: !store.get().settings.muted })
      applySettings()
    },

    toggleCaptions() {
      store.updateSettings({ captionsOn: !store.get().settings.captionsOn })
    },

    /** 字幕を選んで表示する。`null` は「オフ」を表し、選んだ字幕と希望言語は変えない。 */
    selectCaptions(fileName: string | null) {
      if (fileName === null) {
        store.updateSettings({ captionsOn: false })
        return
      }
      const context = current()
      const track =
        context && store.session(context.id)?.data.subtitles.find((item) => item.fileName === fileName)
      if (!track) return
      store.updateSession(context.id, { selectedSubtitle: fileName })
      // 言語が分からない字幕を選んでも、希望言語は変えない(FR-035)。
      store.updateSettings({ captionsOn: true, ...(track.lang !== null && { captionLang: track.lang }) })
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

    /** 始めた長押しを返す。始めなかったら `null` を返す。 */
    beginHold(): HoldState | null {
      const context = ready()
      return context && beginHold(context)
    },

    /** `hold` がまだ続いていれば終える。その後に別の操作が始めた長押しには触れない。 */
    endHold(hold: HoldState) {
      const context = current()
      if (context?.hold === hold) endHold(context)
    },

    showKeyHelp() {
      store.setKeyHelp(true)
    },
  }
}

export type Commands = ReturnType<typeof createCommands>
