import { isAtEnd } from '@/playback/position'
import type { Store } from '@/session/store'
import type { AutoHide } from './auto-hide'
import type { Commands } from './commands'
import { LongPress } from './hold'

/** 2回目のクリックやタップを待つ時間。 */
const doubleMilliseconds = 300

type PointerOptions = Readonly<{ commands: Commands; store: Store; autoHide: AutoHide; signal: AbortSignal }>

/** 映像の表示領域の操作(contracts/ui-operations.md の「3. 映像の表示領域の操作」)。 */
export function watchPointer(
  surface: HTMLElement,
  { commands, store, autoHide, signal }: PointerOptions,
): void {
  const press = new LongPress(commands)
  let touching = false
  /** 最後に押した操作が、クリックやタップか。長押しと、取り消された操作は含まない。 */
  let clicked = false
  let waitingClick: ReturnType<typeof setTimeout> | undefined
  /** 直前のタップ。待っている間に始めたものは、ダブルタップに数えない(FR-044)。 */
  let lastTap: { time: number; side: 1 | -1; session: number } | null = null

  const cancelClick = () => {
    clearTimeout(waitingClick)
    waitingClick = undefined
  }

  /** 先頭からの再生と、拒否された再生の開始は打ち消せないため、ダブルクリックでないと分かるまで待つ。 */
  const mustWait = () => {
    const { session } = store.get()
    return session !== null && (session.phase === 'blocked' || isAtEnd(session.video))
  }

  const click = () => {
    if (waitingClick !== undefined) {
      cancelClick()
    } else if (mustWait()) {
      const session = commands.operable()
      waitingClick = setTimeout(() => {
        waitingClick = undefined
        // 待つ間に別の動画に切り替わったら、その動画への操作にはしない。
        if (commands.operable() === session) commands.togglePlay()
      }, doubleMilliseconds)
    } else {
      commands.togglePlay()
    }
  }

  /** `session` は、始めたときからシークを受け付けているセッション。受け付けていなければ `null`。 */
  const tap = (clientX: number, session: number | null) => {
    const { left, width } = surface.getBoundingClientRect()
    const side = clientX < left + width / 2 ? -1 : 1
    const time = performance.now()
    const isDouble =
      lastTap?.session === session && lastTap.side === side && time - lastTap.time <= doubleMilliseconds
    lastTap = session === null ? null : { time, side, session }
    if (isDouble) commands.seekBy(side * store.get().settings.doubleTapSeconds)
    else autoHide.toggle()
  }

  /** 左ボタンか指を離した。 */
  const release = (event: PointerEvent) => {
    if (!event.isPrimary || event.button !== 0) return
    const kind = press.release()
    clicked = kind !== null && kind !== 'long'
    if (!clicked) return
    if (touching) tap(event.clientX, kind === 'short' ? commands.operable() : null)
    else if (kind === 'short') click()
  }

  const options = { signal }
  surface.addEventListener(
    'pointerdown',
    (event) => {
      if (!event.isPrimary || event.button !== 0) return
      touching = event.pointerType === 'touch'
      // タッチでは、離すまで同じ要素に届く。
      if (!touching) surface.setPointerCapture(event.pointerId)
      press.start()
    },
    options,
  )
  surface.addEventListener('pointerup', release, options)
  // ほかのボタンも押していると、左ボタンを離したことは `pointerup` ではなく `pointermove` で届く。
  surface.addEventListener(
    'pointermove',
    (event) => {
      if ((event.buttons & 1) === 0) release(event)
    },
    options,
  )
  surface.addEventListener(
    'pointercancel',
    (event) => {
      if (event.isPrimary) press.cancel()
    },
    options,
  )
  surface.addEventListener(
    'dblclick',
    () => {
      // 2回目を長押しにしても、ブラウザは `dblclick` を送る(FR-022)。
      if (touching || !clicked) return
      cancelClick()
      commands.toggleFullscreen()
    },
    options,
  )
  // タッチの長押しで出るメニューを抑える。
  surface.addEventListener('contextmenu', (event) => touching && event.preventDefault(), options)
  addEventListener('blur', () => press.cancel(), options)
  signal.addEventListener('abort', () => {
    press.cancel()
    cancelClick()
  })
}
