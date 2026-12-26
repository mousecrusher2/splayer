import type { Session } from '@/session/types'

type Measured = Pick<Session, 'video' | 'measuredDuration'>

/** 全体の長さ。分からなければ、無限大を返す。 */
export function durationOf({ video: { duration }, measuredDuration }: Measured): number {
  if (Number.isNaN(duration)) return 0
  return Number.isFinite(duration) ? duration : (measuredDuration ?? duration)
}

/**
 * 現在位置が末尾にあるか。一時停止中に末尾へ移動した場合も含む。長さが記録されていない動画でも、末尾に達すれば、
 * ブラウザが `duration` を実際の長さに変える(research.md の R15)。
 */
export const isAtEnd = (video: HTMLVideoElement): boolean =>
  video.ended || video.currentTime >= durationOf({ video, measuredDuration: null }) - 0.001

export const clampTime = (session: Measured, seconds: number): number =>
  Math.min(Math.max(seconds, 0), durationOf(session))
