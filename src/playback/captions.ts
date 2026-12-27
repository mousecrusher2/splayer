import { selectSubtitle } from '@/metadata/subtitles/select'
import type { SessionContext } from '@/session/context'
import type { PlayerState } from '@/session/store'
import type { Cue, SubtitleTrack } from '@/session/types'

const nothing: readonly string[] = []

/** 画面に出す字幕の行。再生につれて細かく変わるため、`Store` には入れない(research.md の R13)。 */
class CaptionLines {
  #lines = nothing
  readonly #listeners = new Set<() => void>()

  readonly get = (): readonly string[] => this.#lines

  readonly subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener)
    return () => this.#listeners.delete(listener)
  }

  set(lines: readonly string[]): void {
    const same = lines.length === this.#lines.length && lines.every((line, i) => line === this.#lines[i])
    if (same) return
    this.#lines = lines
    for (const listener of [...this.#listeners]) listener()
  }
}

export const captionLines = new CaptionLines()

/** 表示する字幕。表示がオフか、字幕がなければ `null`。 */
export function activeSubtitle({ session, settings }: PlayerState): SubtitleTrack | null {
  if (!session || !settings.captionsOn) return null
  const { selectedSubtitle, data } = session
  return selectSubtitle(data.subtitles, { selectedSubtitle, captionLang: settings.captionLang })
}

/** `VTTCue` の文はタグとして解釈されるため、記号を書き換える。ブラウザに描かせるときにだけ使われる。 */
const escapeText = (text: string) =>
  text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')

/**
 * 表示する字幕を `TextTrack` に登録し、表示中の行を `captionLines` に出す(research.md の R9)。セッションの
 * 終わりまで続ける。
 */
export function connectCaptions({ store, id, video, signal }: SessionContext): void {
  let track: TextTrack | null = null
  let shown: SubtitleTrack | null = null
  let nativeFullscreen = false
  const cues = new Map<TextTrackCue, Cue>()

  const applyMode = () => {
    if (track) track.mode = shown === null ? 'disabled' : nativeFullscreen ? 'showing' : 'hidden'
  }

  /** ブラウザの通知を待たずに、現在位置の行に更新する。 */
  const showCurrent = () => {
    const { currentTime } = video
    const current = shown?.cues.filter(({ start, end }) => start <= currentTime && currentTime < end)
    captionLines.set(current?.map(({ text }) => text) ?? nothing)
  }

  const replace = (next: SubtitleTrack | null) => {
    if (!track) {
      if (!next) return
      track = video.addTextTrack('subtitles')
      track.addEventListener(
        'cuechange',
        () => {
          const active = [...(track?.activeCues ?? [])].flatMap((cue) => cues.get(cue) ?? [])
          captionLines.set(active.toSorted((a, b) => a.start - b.start).map(({ text }) => text))
        },
        { signal },
      )
    }
    // `disabled` の間は、キューを出し入れできない。
    track.mode = 'hidden'
    for (const cue of cues.keys()) track.removeCue(cue)
    cues.clear()
    for (const cue of next?.cues ?? []) {
      const added = new VTTCue(cue.start, cue.end, escapeText(cue.text))
      cues.set(added, cue)
      track.addCue(added)
    }
    shown = next
    applyMode()
    showCurrent()
  }

  const update = () => {
    const state = store.get()
    if (state.session?.id !== id) return
    const next = activeSubtitle(state)
    // 同名の字幕が置き換わったときも、別の値になる。
    if (next !== shown) replace(next)
  }

  video.addEventListener('seeked', showCurrent, { signal })
  // iPhone の全画面は映像だけを表示するため、その間だけブラウザに描かせる。
  for (const [type, fullscreen] of [
    ['webkitbeginfullscreen', true],
    ['webkitendfullscreen', false],
  ] as const) {
    video.addEventListener(
      type,
      () => {
        nativeFullscreen = fullscreen
        applyMode()
      },
      { signal },
    )
  }
  const unsubscribe = store.subscribe(update)
  signal.addEventListener('abort', () => {
    unsubscribe()
    captionLines.set(nothing)
  })
  update()
}
