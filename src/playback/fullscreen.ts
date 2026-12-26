/** iPhone の Safari が持つ、映像だけの全画面。 */
type NativeFullscreenVideo = HTMLVideoElement & { webkitEnterFullscreen?: () => void }

/** 標準の API がない環境(iPhone)では `fullscreenElement` もなく、`undefined` になる。 */
export const isFullscreen = (): boolean => document.fullscreenElement != null

export function subscribeFullscreen(listener: () => void): () => void {
  document.addEventListener('fullscreenchange', listener)
  return () => document.removeEventListener('fullscreenchange', listener)
}

/**
 * ページ全体を全画面にする。メニューや通知は `body` の直下に描かれ、映像の要素だけを全画面にすると
 * 見えなくなるためである(research.md の R10)。
 */
export function enterFullscreen(video: HTMLVideoElement): void {
  const page = document.documentElement
  if (typeof page.requestFullscreen === 'function') {
    // 拒否されても、表示は `fullscreenchange` に合わせているため、何もしなくてよい。
    page.requestFullscreen().catch(() => {})
  } else {
    ;(video as NativeFullscreenVideo).webkitEnterFullscreen?.()
  }
}

export function exitFullscreen(): void {
  if (isFullscreen()) document.exitFullscreen().catch(() => {})
}
