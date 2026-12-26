/** `loadeddata` が再生前に発生しない環境で、`loadedmetadata` の後に受け入れるまでの時間。 */
const metadataOnlyMilliseconds = 3000

/**
 * 再生前に `loadeddata` が発生しないことのある環境(iPhone と iPad)か。機能の有無では見分けられない。iPad の
 * Safari は、既定では Mac と名乗る。
 */
function mayStopAtMetadata(): boolean {
  const { platform, maxTouchPoints } = navigator
  return /^(iPhone|iPad|iPod)/.test(platform) || (platform === 'MacIntel' && maxTouchPoints > 1)
}

export type MediaLoad = Readonly<{
  video: HTMLVideoElement
  /** 再生できると分かれば `true`、できなければ `false`。`releaseMedia` した後は決まらない。 */
  playable: Promise<boolean>
}>

/** 再生中の要素とは別の要素で読み込み、再生できるかを確かめる(research.md の R6)。 */
export function loadMedia(file: File): MediaLoad {
  const video = document.createElement('video')
  video.preload = 'auto'
  video.playsInline = true
  const playable = new Promise<boolean>((resolve) => {
    let timer: ReturnType<typeof setTimeout> | undefined
    const settle = (result: boolean) => {
      clearTimeout(timer)
      resolve(result)
    }
    video.addEventListener('loadeddata', () => settle(true), { once: true })
    video.addEventListener('error', () => settle(false), { once: true })
    // ほかの環境では、読み込みに時間がかかっているだけで、この後に `error` が届くこともある。
    if (!mayStopAtMetadata()) return
    video.addEventListener(
      'loadedmetadata',
      () => {
        timer = setTimeout(() => settle(true), metadataOnlyMilliseconds)
      },
      { once: true },
    )
  })
  video.src = URL.createObjectURL(file)
  return { video, playable }
}

/** 要素と object URL を解放する。イベントの受け取りをやめてから呼ぶ。 */
export function releaseMedia(video: HTMLVideoElement): void {
  const url = video.src
  video.pause()
  video.removeAttribute('src')
  video.load()
  URL.revokeObjectURL(url)
}
