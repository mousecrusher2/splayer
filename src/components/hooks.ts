import { useEffect, useState, useSyncExternalStore } from 'react'
import { autoHide } from '@/controls/auto-hide'
import { chapterAt } from '@/metadata/chapters'
import { isFullscreen, subscribeFullscreen } from '@/playback/fullscreen'
import { durationOf } from '@/playback/position'
import { usePlayer } from '@/session/store'
import type { Chapter } from '@/session/types'

export const useFullscreen = (): boolean => useSyncExternalStore(subscribeFullscreen, isFullscreen)

export const useControlsVisible = (): boolean => useSyncExternalStore(autoHide.subscribe, autoHide.isVisible)

/** `active` の間は操作部を消さない。 */
export function useKeepControls(reason: string, active: boolean): void {
  useEffect(() => {
    if (!active) return
    autoHide.hold(reason)
    return () => autoHide.release(reason)
  }, [reason, active])
}

const mediaEvents = ['loadedmetadata', 'durationchange', 'resize'] as const

function subscribeMedia(video: HTMLVideoElement | null, listener: () => void): () => void {
  for (const event of mediaEvents) video?.addEventListener(event, listener)
  return () => {
    for (const event of mediaEvents) video?.removeEventListener(event, listener)
  }
}

/** 開いているファイルの全体の長さ。分からなければ 0。 */
export function useDuration(): number {
  const video = usePlayer((state) => state.session?.video ?? null)
  const measuredDuration = usePlayer((state) => state.session?.measuredDuration ?? null)
  const duration = useSyncExternalStore(
    (listener) => subscribeMedia(video, listener),
    () => (video ? durationOf({ video, measuredDuration }) : 0),
  )
  return Number.isFinite(duration) ? duration : 0
}

/** 映像があるか。音声だけのファイルでは `false` になる。 */
export function useHasPicture(video: HTMLVideoElement): boolean {
  return useSyncExternalStore(
    (listener) => subscribeMedia(video, listener),
    () => video.videoWidth > 0,
  )
}

/** 再生位置が変わるたびに呼ぶ。画面の更新は React を通さず、受け取る側で直接行う(research.md の R13)。 */
export function followPosition(video: HTMLVideoElement, onChange: (seconds: number) => void): () => void {
  let shown = Number.NaN
  let frame = 0
  const update = () => {
    const { currentTime } = video
    if (currentTime !== shown) {
      shown = currentTime
      onChange(currentTime)
    }
    frame = requestAnimationFrame(update)
  }
  update()
  return () => cancelAnimationFrame(frame)
}

const noChapters: readonly Chapter[] = []

/** 開いているファイルのチャプター。ファイルの長さを超えるものは含まない。 */
export function useChapters(): readonly Chapter[] {
  const chapters = usePlayer((state) => state.session?.data.chapters ?? noChapters)
  const duration = useDuration()
  return chapters.filter(({ start }) => start < duration)
}

/** 再生位置のチャプター。別のチャプターに移ったときだけ描き直す。 */
export function useCurrentChapter(): Chapter | null {
  const video = usePlayer((state) => state.session?.video ?? null)
  const chapters = useChapters()
  const duration = useDuration()
  return useSyncExternalStore(
    (listener) => (video ? followPosition(video, listener) : () => {}),
    () => (video ? chapterAt(chapters, video.currentTime, duration) : null),
  )
}

/** 画像として表示するための URL。表示しなくなったら破棄する。 */
export function useObjectUrl(blob: Blob): string | null {
  const [created, setCreated] = useState<Readonly<{ blob: Blob; url: string }> | null>(null)
  useEffect(() => {
    const url = URL.createObjectURL(blob)
    // oxlint-disable-next-line react/set-state-in-effect -- URL の破棄と対にするため、描画の中では作れない。
    setCreated({ blob, url })
    return () => URL.revokeObjectURL(url)
  }, [blob])
  // 画像が変わった直後の描画では、まだ前の画像の URL を持っている。
  return created?.blob === blob ? created.url : null
}
