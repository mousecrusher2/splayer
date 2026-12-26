import { useEffect, useSyncExternalStore } from 'react'
import { autoHide } from '@/controls/auto-hide'
import { isFullscreen, subscribeFullscreen } from '@/playback/fullscreen'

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

/** 全体の長さ。分からなければ 0。 */
export function useDuration(video: HTMLVideoElement | null): number {
  return useSyncExternalStore(
    (listener) => subscribeMedia(video, listener),
    () => (video && Number.isFinite(video.duration) ? video.duration : 0),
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
