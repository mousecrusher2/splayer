import type { SessionContext } from '@/session/context'

/** 表示しているフレームを知る手掛かり。`mediaTime` は、分からなければ `null`。 */
export type FramePosition = Readonly<{ currentTime: number; mediaTime: number | null }>

/** `videoFps` は動画本体から求めた値、`dataFps` は `.info.json` の値。 */
export type FrameRates = Readonly<{ videoFps: number | null; dataFps: number | null }>

/** どちらの値もない動画で動かす量。 */
const defaultFps = 30
/** `mediaTime` が現在位置からこれより離れていたら、古いとみなす。 */
const maxLagSeconds = 0.25
/** `mediaTime` と現在位置の差がこれより小さければ、フレームの開始ではなくシーク先の時刻とみなす。 */
const seekTargetSeconds = 0.0005
const boundarySeconds = 0.0006

/** `mediaTime` が使えれば返す。 */
function freshMediaTime({ currentTime, mediaTime }: FramePosition): number | null {
  return mediaTime !== null && Math.abs(currentTime - mediaTime) <= maxLagSeconds ? mediaTime : null
}

/** 表示しているフレームの番号(research.md の R10)。 */
function frameNumber(position: FramePosition, fps: number): number {
  const mediaTime = freshMediaTime(position)
  if (mediaTime === null) return Math.floor(position.currentTime * fps)
  return Math.abs(position.currentTime - mediaTime) < seekTargetSeconds
    ? Math.floor((mediaTime + boundarySeconds) * fps)
    : Math.round(mediaTime * fps)
}

/** 境界を指定すると同じフレームに留まることがあるため、中央を指す。 */
const frameCenter = (number: number, fps: number) => (number + 0.5) / fps

/** 隣のフレームへ動かすときの移動先(秒)。先頭や末尾を超えることがある。 */
export function stepTarget(
  position: FramePosition,
  { videoFps, dataFps }: FrameRates,
  direction: 1 | -1,
): number {
  return videoFps === null
    ? position.currentTime + direction / (dataFps ?? defaultFps)
    : frameCenter(frameNumber(position, videoFps) + direction, videoFps)
}

/** 一時停止したときに位置を揃える先(秒)。揃えないときは `null`。 */
export function pauseTarget(position: FramePosition, videoFps: number | null): number | null {
  return videoFps === null || freshMediaTime(position) === null
    ? null
    : frameCenter(frameNumber(position, videoFps), videoFps)
}

/** 表示したフレームの時刻を記録し続ける。シークの途中は、前のフレームの時刻なので使わない。 */
export function trackFrames(context: SessionContext): void {
  const { video, signal } = context
  if (typeof video.requestVideoFrameCallback !== 'function') return
  video.addEventListener(
    'seeking',
    () => {
      context.mediaTime = null
    },
    { signal },
  )
  const next = () => {
    video.requestVideoFrameCallback((_, { mediaTime }) => {
      if (signal.aborted) return
      if (!video.seeking) context.mediaTime = mediaTime
      next()
    })
  }
  next()
}
