import { isAtEnd } from '@/playback/position'
import type { SessionContext } from '@/session/context'
import { play } from '@/session/start'
import type { HoldState } from '@/session/types'
import type { Commands } from './commands'

const holdRate = 2
const longPressMilliseconds = 500

/** 長押しの2倍速を始める。速度は設定に保存しない(FR-022)。始めなかったら `null` を返す。 */
export function beginHold(context: SessionContext): HoldState | null {
  const { video } = context
  if (context.hold || isAtEnd(video)) return null
  const hold: HoldState = { rate: video.playbackRate, wasPaused: video.paused }
  context.hold = hold
  video.playbackRate = holdRate
  if (video.paused) void play(context)
  return hold
}

/** 長押しする前の速度と、再生中か一時停止中かに戻す。末尾に達していたら、速度だけを戻す(FR-042)。 */
export function endHold(context: SessionContext): void {
  const { hold, video } = context
  if (!hold) return
  context.hold = null
  video.playbackRate = hold.rate
  if (hold.wasPaused) video.pause()
}

/** 短く押したか、長押しか。`ignored` は、短く押したが、始めたときの動画への操作として受け付けられないもの。 */
export type Press = 'short' | 'long' | 'ignored'

type Pressing = {
  /** 押し始めたときに操作を受け付けていたセッションの `id`。 */
  readonly target: number | null
  long: boolean
  /** この操作で始めた長押し。ほかの操作が始めたものは、離しても終えない。 */
  hold: HoldState | null
  timer?: ReturnType<typeof setTimeout>
}

/**
 * 押してから離すまで。500 ms を超えたら、離すまで2倍速にする。準備中に押し始めた操作は、離すまでの間に再生が
 * 始まっても受け付けない(FR-044)。
 */
export class LongPress {
  readonly #commands: Pick<Commands, 'operable' | 'beginHold' | 'endHold'>
  #press: Pressing | null = null

  constructor(commands: Pick<Commands, 'operable' | 'beginHold' | 'endHold'>) {
    this.#commands = commands
  }

  start(): void {
    this.cancel()
    const press: Pressing = { target: this.#commands.operable(), long: false, hold: null }
    press.timer = setTimeout(() => {
      press.long = true
      if (this.#accepts(press.target)) press.hold = this.#commands.beginHold()
    }, longPressMilliseconds)
    this.#press = press
  }

  /** 押していなければ `null`。 */
  release(): Press | null {
    const press = this.#press
    this.cancel()
    if (!press) return null
    if (press.long) return 'long'
    return this.#accepts(press.target) ? 'short' : 'ignored'
  }

  /** 操作が取り消された。後で離しても、何もしない。 */
  cancel(): void {
    const press = this.#press
    if (!press) return
    this.#press = null
    clearTimeout(press.timer)
    if (press.hold) this.#commands.endHold(press.hold)
  }

  #accepts(target: number | null): boolean {
    return target !== null && target === this.#commands.operable()
  }
}
