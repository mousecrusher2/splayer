import type { Phase } from './types'

export type PhaseEvent =
  | Readonly<{ type: 'play' | 'play-rejected' | 'step-back' | 'error' }>
  /** `atEnd` は、`pause` を受けた時点の `video.ended`。 */
  | Readonly<{ type: 'pause'; atEnd: boolean }>
  /** `heldWhilePaused` は、一時停止中に始めた長押しの途中かどうか。 */
  | Readonly<{ type: 'ended'; heldWhilePaused: boolean }>

/** 次の状態を返す。`null` は、ファイルを開いていない状態(`empty`)を表す。 */
export function nextPhase(phase: Phase, event: PhaseEvent): Phase | null {
  switch (event.type) {
    case 'error':
      return null
    case 'play':
      return 'playing'
    case 'play-rejected':
      return phase === 'preparing' ? 'blocked' : phase
    case 'pause':
      // 末尾では `ended` の前に `pause` が届く。続く `ended` で判断する。
      return phase === 'playing' && !event.atEnd ? 'paused' : phase
    case 'ended':
      // `paused` のまま末尾へシークしたときは、`paused` のままにする(FR-042)。
      if (phase !== 'playing') return phase
      return event.heldWhilePaused ? 'paused' : 'ended'
    case 'step-back':
      return phase === 'ended' ? 'paused' : phase
  }
}
