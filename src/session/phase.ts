import type { Phase } from './types'

export type PhaseEvent =
  | Readonly<{ type: 'play' | 'play-rejected' | 'step-back' | 'error' }>
  /** `atEnd` は、`pause` を受けた時点の `video.ended`。 */
  | Readonly<{ type: 'pause'; atEnd: boolean }>
  /** `heldWhilePaused` は、一時停止中に始めた長押しの途中かどうか。 */
  | Readonly<{ type: 'ended'; heldWhilePaused: boolean }>

/** 次の状態を返す。`null` は、ファイルを開いていない状態(`empty`)を表す。 */
export function nextPhase(_phase: Phase, _event: PhaseEvent): Phase | null {
  throw new Error('未実装')
}
