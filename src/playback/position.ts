/** 長さが分からない動画では、無限大を返す。 */
export const durationOf = (video: HTMLVideoElement): number =>
  Number.isNaN(video.duration) ? 0 : video.duration

/** 現在位置が末尾にあるか。一時停止中に末尾へ移動した場合も含む。 */
export const isAtEnd = (video: HTMLVideoElement): boolean =>
  video.ended || video.currentTime >= durationOf(video) - 0.001

export const clampTime = (video: HTMLVideoElement, seconds: number): number =>
  Math.min(Math.max(seconds, 0), durationOf(video))
