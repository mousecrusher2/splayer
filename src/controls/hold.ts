import { isAtEnd } from '@/playback/position'
import type { SessionContext } from '@/session/context'
import { play } from '@/session/start'
import type { Commands } from './commands'

const holdRate = 2
const longPressMilliseconds = 500

/** 長押しの2倍速を始める。速度は設定に保存しない(FR-022)。 */
export function beginHold(context: SessionContext): void {
  const { video } = context
  if (context.hold || isAtEnd(video)) return
  context.hold = { rate: video.playbackRate, wasPaused: video.paused }
  video.playbackRate = holdRate
  if (video.paused) void play(context)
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

/**
 * 押してから離すまで。500 ms を超えたら、離すまで2倍速にする。準備中に押し始めた操作は、離すまでの間に再生が
 * 始まっても受け付けない(FR-044)。
 */
export class LongPress {
  readonly #commands: Pick<Commands, 'operable' | 'beginHold' | 'endHold'>
  #press: { target: object | null; long: boolean; timer: ReturnType<typeof setTimeout> } | null = null

  constructor(commands: Pick<Commands, 'operable' | 'beginHold' | 'endHold'>) {
    this.#commands = commands
  }

  start(): void {
    this.cancel()
    const target = this.#commands.operable()
    const press = {
      target,
      long: false,
      timer: setTimeout(() => {
        press.long = true
        if (this.#accepts(target)) this.#commands.beginHold()
      }, longPressMilliseconds),
    }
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
    if (press.long) this.#commands.endHold()
  }

  #accepts(target: object | null): boolean {
    return target !== null && target === this.#commands.operable()
  }
}
