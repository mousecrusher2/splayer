import { correctionGain } from '@/playback/gain'
import { applyVolume } from '@/playback/volume'
import { nextPhase, type PhaseEvent } from './phase'
import type { Store } from './store'
import type { HoldState } from './types'

/** 1つのセッションの間だけ使うもの。セッションが終わると `signal` で知らせ、丸ごと捨てる。 */
export type SessionContext = {
  readonly store: Store
  readonly id: number
  readonly video: HTMLVideoElement
  readonly signal: AbortSignal
  /** 続きを再生できなくなったことを伝え、ファイルを開いていない状態に戻す。 */
  readonly fail: () => void
  /** 長押しの間だけ持つ。セッションと一緒に捨てられるため、次のセッションには引き継がれない。 */
  hold: HoldState | null
  /** 最後に表示したフレームの時刻(秒)。まだ分からなければ `null`。 */
  mediaTime: number | null
}

export function transition({ store, id, fail }: SessionContext, event: PhaseEvent): void {
  const session = store.session(id)
  if (!session) return
  const phase = nextPhase(session.phase, event)
  if (phase === null) fail()
  else if (phase !== session.phase) store.updateSession(id, { phase })
}

/** 速度、音量、ミュートを、今の設定と補正に合わせる。 */
export function applyOutput({ store, id, video, hold }: SessionContext): void {
  const session = store.session(id)
  if (!session) return
  const { settings } = store.get()
  if (!hold) video.playbackRate = settings.rate
  applyVolume(video, settings, correctionGain(session.loudness))
}
